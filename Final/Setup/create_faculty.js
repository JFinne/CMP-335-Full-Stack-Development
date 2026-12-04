/*
 * create_faculty.js
 * ------------------------------------------------------------------
 * One-time setup script: creates the "faculty" table inside the
 * "registrar" database (run create_db.js first so the database exists).
 *
 * Run it from the Final folder with:   node Setup/create_faculty.js
 *
 * Table layout (matches the capstone requirements):
 *   facID        - unique faculty id. AUTO_INCREMENT means MySQL picks the
 *                  next number for us, so the client never sends an id
 *                  when creating a faculty member.
 *   lastName     - REQUIRED. NOT NULL makes MySQL itself reject a row
 *                  without it (the back-end also checks before inserting).
 *   firstName    - REQUIRED (NOT NULL), same as lastName.
 *   facultyEmail - OPTIONAL, so it is allowed to be NULL.
 *
 * "IF NOT EXISTS" means running the script a second time is harmless:
 * MySQL skips the CREATE instead of throwing "table already exists".
 */
let mysql = require('mysql2');
const dbConfig = require('../dbConfig');

// Connect straight to the registrar database so the table is created there.
const dbCon = mysql.createConnection(dbConfig);

dbCon.connect(function(err) {
  if (err) throw err;
  console.log("Connected!");

  let sql = `CREATE TABLE IF NOT EXISTS faculty (
      facID        INT AUTO_INCREMENT PRIMARY KEY,
      lastName     VARCHAR(255) NOT NULL,
      firstName    VARCHAR(255) NOT NULL,
      facultyEmail VARCHAR(255) NULL
    )`;

  dbCon.query(sql, function (err, result) {
    if (err) throw err;
    console.log("faculty table ready");
    // Close the connection so the script exits instead of hanging open.
    dbCon.end();
  });
});
