import type { ReactNode } from 'react';
import type { LearningChallenge } from '../lib/learning';
import { Card } from './ui';

export function ChallengeList({ challenges, action }: {
  challenges: LearningChallenge[];
  action?: (challenge: LearningChallenge) => ReactNode;
}) {
  if (!challenges.length) return null;
  return (
    <Card className="p-4 sm:p-6">
      <h3 className="text-title">Challenges</h3>
      <ul className="mt-4 space-y-5">
        {challenges.map(challenge => (
          <li key={challenge.id} className="flex flex-wrap items-start gap-x-3 gap-y-2">
            <div className="min-w-0 flex-[1_1_10rem] has-[details[open]]:basis-full">
              <h4 className="text-body font-extrabold leading-snug">{challenge.title}</h4>
              <details>
                <summary className="w-fit min-h-11 cursor-pointer py-3 text-caption text-brand-text hover:underline">
                  Details <span className="sr-only">for {challenge.title}</span>
                  <span className="text-ink-soft"> · {challenge.questions.length} {challenge.questions.length === 1 ? 'question' : 'questions'}</span>
                </summary>
                <p className="max-w-[65ch] text-body text-ink-soft">{challenge.description}</p>
              </details>
            </div>
            {action?.(challenge)}
          </li>
        ))}
      </ul>
    </Card>
  );
}
