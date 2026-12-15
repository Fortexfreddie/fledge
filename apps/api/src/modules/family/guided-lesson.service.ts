import { Injectable } from '@nestjs/common';
import { and, eq, isNull } from 'drizzle-orm';
import { commandDigest } from '../../platform/command-digest';
import { Database } from '../../platform/database';
import { ApiError } from '../../platform/errors';
import { familyLinks } from '../../platform/schema';
import { quoteReplayBuy } from '../replay/lesson-math';
import type { RayReplayDate } from '../replay/ray-market';
import type { GuidedLessonView } from '../replay/replay-responses';
import { applyReplayAction, assertLessonActionRole, lessonView, type ReplayAction, type ReplayRole } from '../replay/replay-workflow';
import { Clock } from '../trading/runtime';
import { getFamilyLink } from './family-access';

type LessonLink = Pick<typeof familyLinks.$inferSelect, 'id' | 'endedAt' | 'limitPercent' | 'lessonState' | 'lessonVersion'>;

function view(link: LessonLink, role: ReplayRole): GuidedLessonView {
  return {
    linkId: link.id, endedAt: link.endedAt?.toISOString() ?? null, limitPercent: link.limitPercent,
    ...lessonView(link.lessonState, role, link.lessonVersion)
  };
}

@Injectable()
export class GuidedLessonService {
  constructor(private readonly database: Database, private readonly clock: Clock) {}

  async read(accountId: string, linkId: string) {
    const { link, role } = await getFamilyLink(this.database.requireDb(), linkId, accountId, false, true);
    if (!link.historical) throw new ApiError(404, 'FAMILY_LINK_NOT_FOUND', 'No shared historical lesson.');
    return view(link, role);
  }

  async preview(accountId: string, linkId: string, date: RayReplayDate, amountUsd: string) {
    const { link } = await getFamilyLink(this.database.requireDb(), linkId, accountId, false);
    if (!link.historical) throw new ApiError(404, 'FAMILY_LINK_NOT_FOUND', 'No shared historical lesson.');
    if (link.lessonState.outcome) throw new ApiError(409, 'LESSON_COMPLETE', 'This lesson already has a final decision.');
    return quoteReplayBuy(date, amountUsd, link.limitPercent);
  }

  async act(accountId: string, linkId: string, action: ReplayAction) {
    const digest = commandDigest(action);
    return this.database.requireDb().transaction(async (tx) => {
      // Unlink acquires the same locks. Membership and link status are read again after waiting.
      const { link, role } = await getFamilyLink(tx, linkId, accountId, true);
      if (!link.historical) throw new ApiError(404, 'FAMILY_LINK_NOT_FOUND', 'No shared historical lesson.');
      if (link.lessonVersion !== action.expectedVersion) {
        assertLessonActionRole(role, action.type, 'family');
        if (action.expectedVersion === link.lessonVersion - 1 && link.lessonLastCommandRole === role && link.lessonLastCommandDigest === digest) {
          return view(link, role);
        }
        throw new ApiError(409, 'GUIDED_LESSON_CHANGED', 'The lesson changed. Refresh the shared lesson before continuing.');
      }
      const state = applyReplayAction(link.lessonState, role, action, this.clock.now(), { limitPercent: link.limitPercent });
      const [updated] = await tx.update(familyLinks).set({
        lessonState: state, lessonVersion: link.lessonVersion + 1, lessonLastCommandRole: role, lessonLastCommandDigest: digest
      }).where(and(eq(familyLinks.id, link.id), isNull(familyLinks.endedAt))).returning();
      if (!updated) throw new ApiError(404, 'FAMILY_LINK_NOT_FOUND', 'Family connection not found.');
      return view(updated, role);
    });
  }
}
