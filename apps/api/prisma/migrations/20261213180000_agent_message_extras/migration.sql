-- Agent chat (MAW-20): an assistant message keeps the quick replies it offered and the proposal it
-- made, so the next turn can resolve "the 4:00 PM one" to a doctor id and start time, and the app
-- can redraw options and confirm cards when a conversation is resumed. Additive and nullable.
ALTER TABLE "AgentMessage" ADD COLUMN "options" JSONB;
ALTER TABLE "AgentMessage" ADD COLUMN "actionId" TEXT;

ALTER TABLE "AgentMessage" ADD CONSTRAINT "AgentMessage_actionId_fkey" FOREIGN KEY ("actionId") REFERENCES "PendingAgentAction"("id") ON DELETE SET NULL ON UPDATE CASCADE;
