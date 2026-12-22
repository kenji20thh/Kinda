CREATE TABLE messages_new (
    backend_id INTEGER PRIMARY KEY AUTOINCREMENT,
    id TEXT NOT NULL UNIQUE,
    chat_id INTEGER NOT NULL,
    sender_id INTEGER NOT NULL,
    content TEXT NOT NULL,
    type TEXT CHECK(type IN ('text', 'emoji')),
    is_deleted BOOLEAN DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(chat_id) REFERENCES chats(id),
    FOREIGN KEY(sender_id) REFERENCES users(id)
);
INSERT INTO messages_new (backend_id, id, chat_id, sender_id, content, type, is_deleted, created_at)
SELECT backend_id, id, chat_id, sender_id, content, type, is_deleted, created_at FROM messages WHERE type IN ('text', 'emoji');
DROP TABLE messages;
ALTER TABLE messages_new RENAME TO messages;
