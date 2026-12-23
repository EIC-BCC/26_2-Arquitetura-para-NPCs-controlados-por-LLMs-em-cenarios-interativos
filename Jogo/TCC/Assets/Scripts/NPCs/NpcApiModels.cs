using System;

[Serializable]
public class ChatRequest
{
    public string npcId;
    public string sessionId;
    public string message;
}

[Serializable]
public class ChatReply
{
    public string npcId;
    public string npcName;
    public string message;
    public string timestamp;
}

[Serializable]
public class ChatHistory
{
    public string playerId;
    public string npcId;
    public int messagesCount;
    public HistoryMessage[] messages;
}

[Serializable]
public class HistoryMessage
{
    public string _id;
    public string role;
    public string content;
    public int sequence;
    public string timestamp;
}