-- CreateTable
CREATE TABLE "TeamMessage" (
    "id" TEXT NOT NULL,
    "ideaSessionId" TEXT NOT NULL,
    "senderUserId" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TeamMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeamChatReadState" (
    "id" TEXT NOT NULL,
    "ideaSessionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "lastReadAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TeamChatReadState_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TeamMessage_ideaSessionId_createdAt_idx" ON "TeamMessage"("ideaSessionId", "createdAt");

-- CreateIndex
CREATE INDEX "TeamMessage_senderUserId_idx" ON "TeamMessage"("senderUserId");

-- CreateIndex
CREATE INDEX "TeamChatReadState_userId_idx" ON "TeamChatReadState"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "TeamChatReadState_ideaSessionId_userId_key" ON "TeamChatReadState"("ideaSessionId", "userId");

-- AddForeignKey
ALTER TABLE "TeamMessage" ADD CONSTRAINT "TeamMessage_ideaSessionId_fkey" FOREIGN KEY ("ideaSessionId") REFERENCES "IdeaSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamMessage" ADD CONSTRAINT "TeamMessage_senderUserId_fkey" FOREIGN KEY ("senderUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamChatReadState" ADD CONSTRAINT "TeamChatReadState_ideaSessionId_fkey" FOREIGN KEY ("ideaSessionId") REFERENCES "IdeaSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamChatReadState" ADD CONSTRAINT "TeamChatReadState_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
