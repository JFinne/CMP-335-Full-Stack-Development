/*
 * create_enrollments.js
 * ------------------------------------------------------------------
 * One-time setup script: creates the "enrollments" table, the
 * student/course table for the Beyond Exceptional (4.0) requirements.
 * Each row means "this student is enrolled in this course".
 *
 * Run it LAST, after create_students.js and create_courses.js, because
 * this table points at both of them:
 *   node Setup/create_enrollments.js
 *
 * Table layout:
 *   enrollID - unique id for the enrollment itself (AUTO_INCREMENT). It
 *              gives each row a simple address, so the API can read,
 *              update and delete one enrollment by id like everything else.
 *   stuID    - REQUIRED. Must exist in the students table (foreign key).
 *   courseID - REQUIRED. Must exist in the courses table (foreign key).
 *
 * RULES MYSQL ENFORCES (a safety net behind the checks in app.js)
 *   - FOREIGN KEY ... REFERENCES: an enrollment can't name a student or
 *     course that doesn't exist.
 *   - UNIQUE (stuID, courseID): the same student can't be enrolled in
 *     the same course twice. (A student can still take many courses, and
 *     a course can still have many students; only the PAIR is unique.)
 *   - ON DELETE CASCADE: deleting a student or a course automatically
 *     deletes their enrollments too, so no enrollment is ever left
 *     pointing at something that's gone.
 *
 * "IF NOT EXISTS" means running the script a second time is harmless.
 */
let mysql = require('mysql2');
const dbConfig = require('../dbConfig');

const dbCon = mysql.createConnection(dbConfig);

dbCon.connect(function(err) {
  if (err) throw err;
  console.log("Connected!");

  let sql = `CREATE TABLE IF NOT EXISTS enrollments (
      enrollID INT AUTO_INCREMENT PRIMARY KEY,
      stuID    INT NOT NULL,
      courseID INT NOT NULL,
      UNIQUE KEY uniqueStudentCourse (stuID, courseID),
      FOREIGN KEY (stuID)    REFERENCES students(stuID)   ON DELETE CASCADE,
      FOREIGN KEY (courseID) REFERENCES courses(courseID) ON DELETE CASCADE
    )`;

  dbCon.query(sql, function (err, result) {
    if (err) throw err;
    console.log("enrollments table ready");
    dbCon.end();
  });
});
