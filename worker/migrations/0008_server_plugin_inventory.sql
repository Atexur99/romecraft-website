CREATE TABLE IF NOT EXISTS server_plugin_inventory (id INTEGER PRIMARY KEY CHECK(id=1), received_at TEXT NOT NULL, minecraft TEXT NOT NULL, paper TEXT NOT NULL, plugins_json TEXT NOT NULL);
