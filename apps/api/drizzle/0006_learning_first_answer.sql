CREATE UNIQUE INDEX "learning_first_answer_once" ON "learning_events" USING btree ("account_id","question_id") WHERE "learning_events"."type" = 'answer' AND "learning_events"."first_answer";
