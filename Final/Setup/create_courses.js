/*
 * create_courses.js
 * ------------------------------------------------------------------
 * One-time setup script: creates the "courses" table inside the
 * "registrar" database. Run create_db.js and create_faculty.js first:
 * this table points at the faculty table, so faculty must exist first.
 *
 * Run it from the Final folder with:   node Setup/create_courses.js
 *
 * Table layout (matches the capstone "Exceptional" requirements):
 *   courseID     - unique course id. AUTO_INCREMENT means MySQL picks the
 *                  next number, so the client never sends an id.
 *   courseNumber - REQUIRED course number such as "CMP335" (NOT NULL).
 *   courseName   - the course title, e.g. "Full-Stack Development".
 *   facID        - REQUIRED id of the faculty member teaching the course.
 *                  It must match a facID in the faculty table (see below).
 *   enrollLimit  - the most students allowed in the course. INT UNSIGNED
 *                  means it can never be negative.
 *
 * THE FOREIGN KEY
 *   "FOREIGN KEY (facID) REFERENCES faculty(facID)" tells MySQL that every
 *   course's facID has to exist in the faculty table. MySQL then enforces
 *   two rules for us, as a safety net behind the checks in app.js:
 *     - you can't save a course with a facID that doesn't exist, and
 *     - "ON DELETE RESTRICT" refuses to delete a faculty member who is
 *       still assigned to a course (capstone Exceptional requirement #2).
 *   The column is named facID, the same as in the faculty table, so
 *   joining the two tables reads naturally.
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

  let sql = `CREATE TABLE IF NOT EXISTS courses (
      courseID     INT AUTO_INCREMENT PRIMARY KEY,
      courseNumber VARCHAR(20)  NOT NULL,
      courseName   VARCHAR(255) NULL,
      facID        INT          NOT NULL,
      enrollLimit  INT UNSIGNED NULL,
      FOREIGN KEY (facID) REFERENCES faculty(facID) ON DELETE RESTRICT
    )`;

  dbCon.query(sql, function (err, result) {
    if (err) throw err;
    console.log("courses table ready");
    // Close the connection so the script exits instead of hanging open.
    dbCon.end();
  });
});
