/*
 * create_db.js
 * ------------------------------------------------------------------
 * One-time setup script: creates the "registrar" database. Run this
 * first, then create_faculty.js, create_students.js and create_courses.js.
 *
 * Run it from the Final folder with:   node Setup/create_db.js
 *
 * The connection settings come from dbConfig.js (which reads .env).
 * We connect WITHOUT a database here, because the database doesn't exist
 * yet: "{ database, ...serverSettings }" pulls the database name out and
 * keeps everything else (host, user, password) in serverSettings.
 *
 * mysql.escapeId() wraps the name in backticks so it is safe to put into
 * the SQL. "IF NOT EXISTS" makes running the script twice harmless.
 */
let mysql = require('mysql2');
const dbConfig = require('../dbConfig');

const { database, ...serverSettings } = dbConfig;
let con = mysql.createConnection(serverSettings);

con.connect(function(err) {
  if (err) throw err;
  console.log("Connected!");
  con.query(`CREATE DATABASE IF NOT EXISTS ${mysql.escapeId(database)}`, function (err, result) {
    if (err) throw err;
    console.log(`Database "${database}" ready`);
    con.end();
  });
});
