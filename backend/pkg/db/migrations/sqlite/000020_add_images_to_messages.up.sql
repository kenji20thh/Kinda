-- SQLite cannot alter a CHECK constraint, so the table is rebuilt.
CREATE TABLE messages_new (
    backend_id INTEGER PRIMARY KEY AUTOINCREMENT,
    id TEXT NOT NULL UNIQUE,
    chat_id INTEGER NOT NULL,
    sender_id INTEGER NOT NULL,
    receiver_id INTEGER,
    content TEXT NOT NULL,
    type TEXT CHECK(type IN ('text', 'emoji', 'image', 'gif')),
    image TEXT,
    is_deleted BOOLEAN DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(chat_id) REFERENCES chats(id),
    FOREIGN KEY(sender_id) REFERENCES users(id),
    FOREIGN KEY(receiver_id) REFERENCES users(id)
);
INSERT INTO messages_new (backend_id, id, chat_id, sender_id, content, type, is_deleted, created_at, receiver_id)
SELECT m.backend_id, m.id, m.chat_id, m.sender_id, m.content, m.type, m.is_deleted, m.created_at,
    CASE WHEN c.user1_id = m.sender_id THEN c.user2_id ELSE c.user1_id END
FROM messages m LEFT JOIN chats c ON c.id = m.chat_id;
DROP TABLE messages;
ALTER TABLE messages_new RENAME TO messages;
