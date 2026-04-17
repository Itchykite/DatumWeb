const express = require("express");
const session = require("express-session");
const mysql = require("mysql2/promise");
const path = require("path");

const app = express();
const PORT = 8080;

app.use(express.json());
app.use(
  session({
    secret: "datum-secret",
    resave: false,
    saveUninitialized: false,
    rolling: true,
    cookie: { maxAge: 5 * 60 * 1000 },
  }),
);

app.use(express.static(path.join(process.cwd(), "public")));

app.get("/", (req, res) => {
  res.sendFile(path.join(process.cwd(), "public", "login.html"));
});

async function getPool(req) {
  if (!req.session.db) {
    const err = new Error("Brak połączenia z bazą danych");
    err.status = 401;
    throw err;
  }
  const { host, port, user, password, dbName } = req.session.db;
  return mysql.createPool({
    host,
    port,
    user,
    password,
    database: dbName,
    connectionLimit: 5,
  });
}

app.post("/api/connect", async (req, res) => {
  const { host, port, user, password, dbName } = req.body;
  try {
    const pool = await mysql.createPool({
      host,
      port,
      user,
      password,
      database: dbName,
    });
    await pool.query("SELECT 1");
    req.session.db = { host, port, user, password, dbName };
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: String(err) });
  }
});

app.post("/api/disconnect", (req, res) => {
  req.session.db = null;
  res.json({ ok: true });
});

app.get("/api/tables", async (req, res) => {
  try {
    const pool = await getPool(req);
    const [rows] = await pool.query("SHOW TABLES");
    const names = rows.map((r) => Object.values(r)[0]);
    res.json(names);
  } catch (err) {
    res.status(err.status || 400).json({ error: String(err.message || err) });
  }
});

app.post("/api/table-columns", async (req, res) => {
  try {
    const pool = await getPool(req);
    const { tableName } = req.body;

    const [cols] = await pool.query(
      "SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? ORDER BY ORDINAL_POSITION",
      [tableName],
    );

    const [fks] = await pool.query(
      `
      SELECT COLUMN_NAME, REFERENCED_TABLE_NAME, REFERENCED_COLUMN_NAME
      FROM information_schema.KEY_COLUMN_USAGE
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = ?
        AND REFERENCED_TABLE_NAME IS NOT NULL
    `,
      [tableName],
    );

    const foreignKeys = {};
    for (const fk of fks) {
      const [descCols] = await pool.query(
        `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? ORDER BY ORDINAL_POSITION`,
        [fk.REFERENCED_TABLE_NAME],
      );
      const descriptive_columns = descCols
        .map((c) => c.COLUMN_NAME)
        .filter((c) => c.toLowerCase() !== "id");

      foreignKeys[fk.COLUMN_NAME] = {
        column_name: fk.COLUMN_NAME,
        referenced_table: fk.REFERENCED_TABLE_NAME,
        referenced_column: fk.REFERENCED_COLUMN_NAME,
        descriptive_columns,
        join_alias: `${fk.COLUMN_NAME}__display`,
      };
    }

    res.json({
      columns: cols.map((c) => c.COLUMN_NAME),
      foreignKeys,
    });
  } catch (err) {
    res.status(err.status || 400).json({ error: String(err.message || err) });
  }
});

app.post("/api/table-content", async (req, res) => {
  try {
    const pool = await getPool(req);
    const { tableName } = req.body;

    const [fks] = await pool.query(
      `
      SELECT COLUMN_NAME, REFERENCED_TABLE_NAME, REFERENCED_COLUMN_NAME
      FROM information_schema.KEY_COLUMN_USAGE
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = ?
        AND REFERENCED_TABLE_NAME IS NOT NULL
    `,
      [tableName],
    );

    let selectClauses = ["main_table.*"];
    let joinClauses = [];

    for (let i = 0; i < fks.length; i++) {
      const fk = fks[i];
      const [descCols] = await pool.query(
        `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? ORDER BY ORDINAL_POSITION`,
        [fk.REFERENCED_TABLE_NAME],
      );
      const descriptive_columns = descCols
        .map((c) => c.COLUMN_NAME)
        .filter((c) => c.toLowerCase() !== "id");

      const alias = `jt${i}`;
      for (const col of descriptive_columns) {
        selectClauses.push(
          `\`${alias}\`.\`${col}\` AS \`${fk.COLUMN_NAME}__${col}\``,
        );
      }

      joinClauses.push(
        `LEFT JOIN \`${fk.REFERENCED_TABLE_NAME}\` AS \`${alias}\` ON \`main_table\`.\`${fk.COLUMN_NAME}\` = \`${alias}\`.\`${fk.REFERENCED_COLUMN_NAME}\``,
      );
    }

    const query = `SELECT ${selectClauses.join(", ")} FROM \`${tableName}\` AS main_table ${joinClauses.join(
      " ",
    )}`;
    const [rows] = await pool.query(query);
    res.json(rows);
  } catch (err) {
    res.status(err.status || 400).json({ error: String(err.message || err) });
  }
});

app.post("/api/foreign-key-values", async (req, res) => {
  try {
    const pool = await getPool(req);
    const { fkInfo } = req.body;

    const concatExpr = fkInfo.descriptive_columns
      .map((c) => `IFNULL(\`${c}\`,'')`)
      .join(", ' ', ");

    const query = `
      SELECT \`${fkInfo.referenced_column}\` AS id,
             TRIM(CONCAT(${concatExpr})) AS display
      FROM \`${fkInfo.referenced_table}\`
      ORDER BY display ASC
    `;

    const [rows] = await pool.query(query);
    res.json(rows);
  } catch (err) {
    res.status(err.status || 400).json({ error: String(err.message || err) });
  }
});

app.post("/api/insert", async (req, res) => {
  try {
    const pool = await getPool(req);
    const { tableName, record } = req.body;
    const columns = Object.keys(record);
    const placeholders = columns.map(() => "?").join(", ");
    const values = columns.map((c) => record[c]);

    const query = `INSERT INTO \`${tableName}\` (${columns
      .map((c) => `\`${c}\``)
      .join(", ")}) VALUES (${placeholders})`;
    await pool.query(query, values);
    res.json({ ok: true });
  } catch (err) {
    res.status(err.status || 400).json({ error: String(err.message || err) });
  }
});

app.post("/api/update", async (req, res) => {
  try {
    const pool = await getPool(req);
    const { tableName, recordId, primaryKeyColumn, updatedRecord } = req.body;
    const columns = Object.keys(updatedRecord);
    const setSql = columns.map((c) => `\`${c}\` = ?`).join(", ");
    const values = columns.map((c) => updatedRecord[c]);
    values.push(recordId);

    const query = `UPDATE \`${tableName}\` SET ${setSql} WHERE \`${primaryKeyColumn}\` = ?`;
    await pool.query(query, values);
    res.json({ ok: true });
  } catch (err) {
    res.status(err.status || 400).json({ error: String(err.message || err) });
  }
});

app.post("/api/delete", async (req, res) => {
  try {
    const pool = await getPool(req);
    const { tableName, recordId, primaryKeyColumn } = req.body;
    const query = `DELETE FROM \`${tableName}\` WHERE \`${primaryKeyColumn}\` = ?`;
    await pool.query(query, [recordId]);
    res.json({ ok: true });
  } catch (err) {
    res.status(err.status || 400).json({ error: String(err.message || err) });
  }
});

app.post("/api/create-table", async (req, res) => {
  try {
    const pool = await getPool(req);
    const { tableName, pkName, columns, foreignKeys } = req.body;

    const primaryKey = pkName || "id";

    const colDefs = (columns || [])
      .filter((col) => col.name)
      .map((col) => `\`${col.name}\` ${col.type}`)
      .join(", ");

    const fkDefs = (foreignKeys || [])
      .filter((fk) => fk.column && fk.referencedTable && fk.referencedColumn)
      .map(
        (fk) =>
          `FOREIGN KEY (\`${fk.column}\`) REFERENCES \`${fk.referencedTable}\`(\`${fk.referencedColumn}\`)`,
      )
      .join(", ");

    const allDefs = [
      `\`${primaryKey}\` INT AUTO_INCREMENT PRIMARY KEY`,
      colDefs,
      fkDefs,
    ]
      .filter(Boolean)
      .join(", ");

    await pool.query(`CREATE TABLE \`${tableName}\` (${allDefs})`);
    res.json({ ok: true });
  } catch (err) {
    res.status(err.status || 400).json({ error: String(err.message || err) });
  }
});

app.post("/api/update-table", async (req, res) => {
  try {
    const pool = await getPool(req);
    const { tableName, newTableName, columns } = req.body;

    if (newTableName && newTableName !== tableName) {
      await pool.query(`RENAME TABLE \`${tableName}\` TO \`${newTableName}\``);
    }

    const effectiveTable =
      newTableName && newTableName !== tableName ? newTableName : tableName;

    for (const col of columns || []) {
      if (col.action === "add" && col.name) {
        await pool.query(
          `ALTER TABLE \`${effectiveTable}\` ADD COLUMN \`${col.name}\` ${col.type}`,
        );
      } else if (col.action === "modify" && col.name) {
        await pool.query(
          `ALTER TABLE \`${effectiveTable}\` MODIFY COLUMN \`${col.name}\` ${col.type}`,
        );
      } else if (col.action === "delete" && col.name) {
        const [fkRows] = await pool.query(
          `SELECT CONSTRAINT_NAME FROM information_schema.KEY_COLUMN_USAGE
           WHERE TABLE_SCHEMA = DATABASE()
             AND TABLE_NAME = ?
             AND COLUMN_NAME = ?
             AND REFERENCED_TABLE_NAME IS NOT NULL`,
          [effectiveTable, col.name],
        );
        for (const fk of fkRows) {
          await pool.query(
            `ALTER TABLE \`${effectiveTable}\` DROP FOREIGN KEY \`${fk.CONSTRAINT_NAME}\``,
          );
        }
        await pool.query(
          `ALTER TABLE \`${effectiveTable}\` DROP COLUMN \`${col.name}\``,
        );
      } else if (col.action === "add-fk" && col.column) {
        const constraintName = `fk_${effectiveTable}_${col.column}`;
        await pool.query(
          `ALTER TABLE \`${effectiveTable}\`
           ADD CONSTRAINT \`${constraintName}\`
           FOREIGN KEY (\`${col.column}\`)
           REFERENCES \`${col.referencedTable}\`(\`${col.referencedColumn}\`)`,
        );
      }
    }

    res.json({ ok: true });
  } catch (err) {
    res.status(err.status || 400).json({ error: String(err.message || err) });
  }
});

app.post("/api/delete-table", async (req, res) => {
  try {
    const pool = await getPool(req);
    const { tableName } = req.body;
    const query = `DROP TABLE \`${tableName}\``;
    await pool.query(query);
    res.json({ ok: true });
  } catch (err) {
    res.status(err.status || 400).json({ error: String(err.message || err) });
  }
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Server listening on http://0.0.0.0:${PORT}`);
});
