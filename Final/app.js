/*
 * app.js - Back-end for the College Registration System (capstone)
 * ==================================================================
 * An Express web server that talks to the MySQL "registrar" database.
 * It provides four services, each with full CRUD (Create, Read, Update,
 * Delete): Student ("students" table), Faculty ("faculty" table), Course
 * ("courses" table) and Enrollment ("enrollments" table).
 *   - Every course is taught by one faculty member, so the courses table
 *     stores that member's facID.
 *   - Each enrollment links one student (stuID) to one course (courseID).
 *     That one table answers both "which courses is this student taking?"
 *     (a student's schedule) and "who is in this course?" (a roster).
 *
 * Start it from the Final folder with:   node app.js
 * Then open the web pages at http://localhost:3000/ (they live in the
 * "public" folder), or call the API from Postman at http://localhost:3000/api/
 *
 * ENDPOINTS
 *   GET    /api/students        -> list every student
 *   GET    /api/students/:id    -> one student by stuID
 *   POST   /api/students        -> create a student (MySQL makes the id)
 *   PUT    /api/students/:id    -> update a student by stuID
 *   DELETE /api/students/:id    -> delete a student by stuID
 *                                  (their enrollments are removed too)
 *   GET    /api/students/:id/courses -> that student's course schedule
 *
 *   GET    /api/faculty        -> list every faculty member
 *   GET    /api/faculty/:id    -> one faculty member by facID
 *   POST   /api/faculty        -> create a faculty member (MySQL makes the id)
 *   PUT    /api/faculty/:id    -> update a faculty member by facID
 *   DELETE /api/faculty/:id    -> delete a faculty member by facID
 *                                 (refused if they still teach a course)
 *   GET    /api/faculty/:id/courses -> that faculty member's schedule
 *   GET    /api/faculty/:id/roster  -> every student in every course
 *                                      they teach
 *
 *   GET    /api/courses        -> list every course (with faculty name
 *                                 and how many students are enrolled)
 *   GET    /api/courses/:id    -> one course by courseID
 *   POST   /api/courses        -> create a course (MySQL makes the id)
 *   PUT    /api/courses/:id    -> update a course by courseID
 *   DELETE /api/courses/:id    -> delete a course by courseID
 *                                 (its enrollments are removed too)
 *   GET    /api/courses/:id/students -> that course's roster
 *
 *   GET    /api/enrollments     -> list every enrollment (with names)
 *   GET    /api/enrollments/:id -> one enrollment by enrollID
 *   POST   /api/enrollments     -> enroll a student in a course
 *   PUT    /api/enrollments/:id -> change an enrollment's student/course
 *   DELETE /api/enrollments/:id -> remove an enrollment (drop the course)
 *
 * STATUS CODES the API sends back
 *   200 OK          - the request worked
 *   201 Created     - a new record was added (POST)
 *   400 Bad Request - the client sent bad data (missing name, id that
 *                     isn't a number, a facID that doesn't exist, etc.)
 *   404 Not Found   - no record exists with the id in the URL
 *   409 Conflict    - the request clashes with other data, e.g. deleting
 *                     a faculty member who is still assigned to a course,
 *                     enrolling a student in the same course twice, or
 *                     enrolling into a course that is already full
 *   500 Server Err. - something went wrong talking to MySQL
 *
 * HOW ID VALIDATION WORKS (requirement #3)
 *   Every route that has an :id in the URL (GET one, PUT, DELETE) runs a
 *   helper called findStudent, findFaculty, findCourse or findEnrollment
 *   BEFORE the
 *   route's own code. Each of those helpers:
 *     1. checks that the id is a positive whole number (else 400), and
 *     2. SELECTs that record to prove it exists (else 404).
 *   Only if both checks pass does Express move on to the real handler.
 *   This kind of "runs first, then hands off" function is called
 *   middleware in Express.
 *
 * SECURITY NOTE
 *   Every SQL statement uses ? placeholders instead of gluing user input
 *   into the SQL string. mysql2 fills in the ? values safely, which
 *   prevents SQL injection attacks.
 */

const express = require('express');
const mysql = require('mysql2');
const dbConfig = require('./dbConfig');
const path = require('path');
const app = express();

// ------------------------------------------------------------------
// Database connection
// ------------------------------------------------------------------
// Settings (including the password) come from dbConfig.js, which reads
// the .env file, so no password is written in this file.
const dbCon = mysql.createConnection(dbConfig);

dbCon.connect((err) => {
  if (err) throw err;
  console.log("Connected to the registrar database");
});

// Lets Express turn a JSON request body into the req.body object.
app.use(express.json());

// Serves the front-end. Any file in the "public" folder can be opened in
// the browser, e.g. http://localhost:3000/students.html, and
// http://localhost:3000/ shows public/index.html. Because the pages come
// from the same server as the API, their fetch() calls can just use paths
// like "/api/students" with no extra setup. path.join(__dirname, ...)
// finds the folder next to app.js no matter where node was started from.
app.use(express.static(path.join(__dirname, 'public')));

// ------------------------------------------------------------------
// Helper functions
// ------------------------------------------------------------------

/*
 * Pulls the student fields out of a request body and checks them.
 * Returns { errors, student }:
 *   errors  - a list of problems (empty list means the data is good)
 *   student - cleaned-up values ready to save to the database
 * Names are trimmed so "   " (only spaces) counts as missing. A blank
 * email is stored as NULL because the email is optional.
 */
function validateStudent(body) {
  const errors = [];
  const lastName = typeof body.lastName === 'string' ? body.lastName.trim() : '';
  const firstName = typeof body.firstName === 'string' ? body.firstName.trim() : '';
  const rawEmail = typeof body.studentEmail === 'string' ? body.studentEmail.trim() : '';

  if (!lastName) errors.push("lastName is required.");
  if (!firstName) errors.push("firstName is required.");

  return {
    errors,
    student: { lastName, firstName, studentEmail: rawEmail || null }
  };
}

function validateFaculty(body) {
  const errors = [];
  const lastName = typeof body.lastName === 'string' ? body.lastName.trim() : '';
  const firstName = typeof body.firstName === 'string' ? body.firstName.trim() : '';
  const rawEmail = typeof body.facultyEmail === 'string' ? body.facultyEmail.trim() : '';

  if (!lastName) errors.push("lastName is required.");
  if (!firstName) errors.push("firstName is required.");

  return {
    errors,
    faculty: { lastName, firstName, facultyEmail: rawEmail || null }
  };
}

/*
 * Middleware that validates the :id in the URL and makes sure a student
 * with that id exists. If it does, the student is saved on req.student
 * and next() hands control to the route handler. If not, it answers
 * with 400 or 404 itself and the route handler never runs.
 */
function findStudent(req, res, next) {
  const id = Number(req.params.id);

  // Number("abc") is NaN, Number("2.5") is not an integer, and ids start at 1.
  if (!Number.isInteger(id) || id < 1) {
    return res.status(400).send({ error: "Student id must be a positive whole number." });
  }

  dbCon.query("SELECT * FROM students WHERE stuID = ?", [id], (err, result) => {
    if (err) return res.status(500).send({ error: err.message });
    if (result.length === 0) {
      return res.status(404).send({ error: `No student found with id ${id}.` });
    }
    req.student = result[0];
    next();
  });
}

function findFaculty(req, res, next) {
  const id = Number(req.params.id);

  // Number("abc") is NaN, Number("2.5") is not an integer, and ids start at 1.
  if (!Number.isInteger(id) || id < 1) {
    return res.status(400).send({ error: "Faculty id must be a positive whole number." });
  }

  dbCon.query("SELECT * FROM faculty WHERE facID = ?", [id], (err, result) => {
    if (err) return res.status(500).send({ error: err.message });
    if (result.length === 0) {
      return res.status(404).send({ error: `No faculty member found with id ${id}.` });
    }
    req.faculty = result[0];
    next();
  });
}

/*
 * Turns a value into a whole number that is 1 or more, or returns null if
 * it can't. Accepts real numbers (5) and number-looking strings ("5"),
 * because HTML form fields always hand JavaScript strings.
 */
function toPositiveInt(value) {
  if (typeof value === 'string' && value.trim() !== '') value = Number(value);
  return Number.isInteger(value) && value >= 1 ? value : null;
}

/*
 * Pulls the course fields out of a request body and checks them, the same
 * way validateStudent does. Returns { errors, course }.
 *   courseNumber - required (e.g. "CMP335"); stored in upper case.
 *   courseName   - optional; blank becomes NULL.
 *   facID        - required and must be a positive whole number. Whether
 *                  that faculty member actually exists is checked against
 *                  the database separately (see checkFacultyExists).
 *   enrollLimit  - optional; if given it must be a positive whole number.
 */
function validateCourse(body) {
  const errors = [];
  const courseNumber = typeof body.courseNumber === 'string' ? body.courseNumber.trim().toUpperCase() : '';
  const courseName = typeof body.courseName === 'string' ? body.courseName.trim() : '';
  const facID = toPositiveInt(body.facID);

  // "Not given" means missing, null, or an empty string from a blank form field.
  const limitGiven = body.enrollLimit !== undefined && body.enrollLimit !== null && body.enrollLimit !== '';
  const enrollLimit = limitGiven ? toPositiveInt(body.enrollLimit) : null;

  if (!courseNumber) errors.push("courseNumber is required.");
  if (facID === null) errors.push("facID is required and must be a positive whole number.");
  if (limitGiven && enrollLimit === null) errors.push("enrollLimit must be a positive whole number.");

  return {
    errors,
    course: { courseNumber, courseName: courseName || null, facID, enrollLimit }
  };
}

/*
 * Checks the database for a faculty member with the given facID, then
 * calls done(err, exists). Used before saving a course, so a course can
 * never point at a faculty member who doesn't exist.
 */
function checkFacultyExists(facID, done) {
  dbCon.query("SELECT facID FROM faculty WHERE facID = ?", [facID], (err, result) => {
    if (err) return done(err);
    done(null, result.length > 0);
  });
}

/*
 * Every course read uses this SELECT. The JOIN looks up each course's
 * faculty member by facID and adds their name to the row, so the client
 * gets the course info and the teacher's name in one response.
 * "AS facultyFirstName" renames the column so it isn't confused with a
 * student's firstName.
 * enrolledCount is a "subquery": for each course it counts the rows in
 * the enrollments table with that courseID, i.e. how many seats are taken.
 */
const COURSE_SELECT = `
  SELECT c.courseID, c.courseNumber, c.courseName, c.enrollLimit, c.facID,
         f.firstName AS facultyFirstName, f.lastName AS facultyLastName,
         (SELECT COUNT(*) FROM enrollments e WHERE e.courseID = c.courseID) AS enrolledCount
  FROM courses c
  JOIN faculty f ON c.facID = f.facID`;

// Same job as findStudent, for the courses table. Saves the course on req.course.
function findCourse(req, res, next) {
  const id = Number(req.params.id);

  if (!Number.isInteger(id) || id < 1) {
    return res.status(400).send({ error: "Course id must be a positive whole number." });
  }

  dbCon.query(COURSE_SELECT + " WHERE c.courseID = ?", [id], (err, result) => {
    if (err) return res.status(500).send({ error: err.message });
    if (result.length === 0) {
      return res.status(404).send({ error: `No course found with id ${id}.` });
    }
    req.course = result[0];
    next();
  });
}

// ------------------------------------------------------------------
// Student routes
// ------------------------------------------------------------------

// READ ALL - every student, ordered by id.
app.get('/api/students', (req, res) => {
  dbCon.query("SELECT * FROM students ORDER BY stuID", (err, result) => {
    if (err) return res.status(500).send({ error: err.message });
    res.send(result);
  });
});

// READ ONE - findStudent already looked the student up, so just send it.
app.get('/api/students/:id', findStudent, (req, res) => {
  res.send(req.student);
});

// CREATE - stuID is left out of the INSERT so AUTO_INCREMENT generates it.
// result.insertId tells us which id MySQL picked.
app.post('/api/students', (req, res) => {
  const { errors, student } = validateStudent(req.body || {});
  if (errors.length > 0) return res.status(400).send({ errors });

  const sql = "INSERT INTO students (lastName, firstName, studentEmail) VALUES (?, ?, ?)";
  dbCon.query(sql, [student.lastName, student.firstName, student.studentEmail], (err, result) => {
    if (err) return res.status(500).send({ error: err.message });
    res.status(201).send({ stuID: result.insertId, ...student });
  });
});

// UPDATE - findStudent confirms the id exists, then the new values are
// checked with the same rules as POST before saving.
app.put('/api/students/:id', findStudent, (req, res) => {
  const { errors, student } = validateStudent(req.body || {});
  if (errors.length > 0) return res.status(400).send({ errors });

  const id = req.student.stuID;
  const sql = "UPDATE students SET lastName = ?, firstName = ?, studentEmail = ? WHERE stuID = ?";
  dbCon.query(sql, [student.lastName, student.firstName, student.studentEmail, id], (err) => {
    if (err) return res.status(500).send({ error: err.message });
    res.send({ stuID: id, ...student });
  });
});

// DELETE - findStudent confirms the id exists, then the row is removed.
// The deleted record is sent back so the client can see what was removed.
app.delete('/api/students/:id', findStudent, (req, res) => {
  dbCon.query("DELETE FROM students WHERE stuID = ?", [req.student.stuID], (err) => {
    if (err) return res.status(500).send({ error: err.message });
    res.send({ message: "Student deleted.", student: req.student });
  });
});

// ------------------------------------------------------------------
// Faculty routes
// ------------------------------------------------------------------

// READ ALL - every faculty member, ordered by id.
app.get('/api/faculty', (req, res) => {
  dbCon.query("SELECT * FROM faculty ORDER BY facID", (err, result) => {
    if (err) return res.status(500).send({ error: err.message });
    res.send(result);
  });
});

// READ ONE - findFaculty already looked the faculty member up, so just send it.
app.get('/api/faculty/:id', findFaculty, (req, res) => {
  res.send(req.faculty);
});

// CREATE - facID is left out of the INSERT so AUTO_INCREMENT generates it.
// result.insertId tells us which id MySQL picked.
app.post('/api/faculty', (req, res) => {
  const { errors, faculty } = validateFaculty(req.body || {});
  if (errors.length > 0) return res.status(400).send({ errors });

  const sql = "INSERT INTO faculty (lastName, firstName, facultyEmail) VALUES (?, ?, ?)";
  dbCon.query(sql, [faculty.lastName, faculty.firstName, faculty.facultyEmail], (err, result) => {
    if (err) return res.status(500).send({ error: err.message });
    res.status(201).send({ facID: result.insertId, ...faculty });
  });
});

// UPDATE - findFaculty confirms the id exists, then the new values are
// checked with the same rules as POST before saving.
app.put('/api/faculty/:id', findFaculty, (req, res) => {
  const { errors, faculty } = validateFaculty(req.body || {});
  if (errors.length > 0) return res.status(400).send({ errors });

  const id = req.faculty.facID;
  const sql = "UPDATE faculty SET lastName = ?, firstName = ?, facultyEmail = ? WHERE facID = ?";
  dbCon.query(sql, [faculty.lastName, faculty.firstName, faculty.facultyEmail, id], (err) => {
    if (err) return res.status(500).send({ error: err.message });
    res.send({ facID: id, ...faculty });
  });
});

// DELETE - findFaculty confirms the id exists. Then, before deleting, we
// make sure this faculty member isn't assigned to any course (capstone
// Exceptional requirement #2). If they are, answer 409 Conflict and list
// the courses so the user knows what to reassign or delete first.
app.delete('/api/faculty/:id', findFaculty, (req, res) => {
  const id = req.faculty.facID;

  dbCon.query("SELECT courseID, courseNumber, courseName FROM courses WHERE facID = ?", [id], (err, courses) => {
    if (err) return res.status(500).send({ error: err.message });
    if (courses.length > 0) {
      return res.status(409).send({
        error: `Faculty member ${id} is assigned to ${courses.length} course(s). Reassign or delete those courses first.`,
        courses
      });
    }

    dbCon.query("DELETE FROM faculty WHERE facID = ?", [id], (err) => {
      // Safety net: if a course was added in between our check and the
      // DELETE, MySQL's foreign key blocks the delete with this error code.
      if (err && err.code === 'ER_ROW_IS_REFERENCED_2') {
        return res.status(409).send({ error: `Faculty member ${id} is assigned to a course.` });
      }
      if (err) return res.status(500).send({ error: err.message });
      res.send({ message: "Faculty member deleted.", faculty: req.faculty });
    });
  });
});

// FACULTY SCHEDULE - every course taught by one faculty member.
// findFaculty validates the id first, so an unknown faculty id gets a 404
// instead of an empty list. The response pairs the faculty member with
// their courses: { faculty: {...}, courses: [...] }.
app.get('/api/faculty/:id/courses', findFaculty, (req, res) => {
  const sql = COURSE_SELECT + " WHERE c.facID = ? ORDER BY c.courseNumber";
  dbCon.query(sql, [req.faculty.facID], (err, courses) => {
    if (err) return res.status(500).send({ error: err.message });
    res.send({ faculty: req.faculty, courses });
  });
});

// ------------------------------------------------------------------
// Course routes
// ------------------------------------------------------------------

// READ ALL - every course with its faculty member's name.
app.get('/api/courses', (req, res) => {
  dbCon.query(COURSE_SELECT + " ORDER BY c.courseID", (err, result) => {
    if (err) return res.status(500).send({ error: err.message });
    res.send(result);
  });
});

// READ ONE - findCourse already looked the course up (with the faculty name).
app.get('/api/courses/:id', findCourse, (req, res) => {
  res.send(req.course);
});

// CREATE - check the fields, then make sure the facID belongs to a real
// faculty member, then INSERT. courseID is generated by AUTO_INCREMENT.
app.post('/api/courses', (req, res) => {
  const { errors, course } = validateCourse(req.body || {});
  if (errors.length > 0) return res.status(400).send({ errors });

  checkFacultyExists(course.facID, (err, exists) => {
    if (err) return res.status(500).send({ error: err.message });
    if (!exists) return res.status(400).send({ errors: [`No faculty member found with facID ${course.facID}.`] });

    const sql = "INSERT INTO courses (courseNumber, courseName, facID, enrollLimit) VALUES (?, ?, ?, ?)";
    dbCon.query(sql, [course.courseNumber, course.courseName, course.facID, course.enrollLimit], (err, result) => {
      if (err) return res.status(500).send({ error: err.message });
      res.status(201).send({ courseID: result.insertId, ...course });
    });
  });
});

// UPDATE - findCourse confirms the course exists, then the new values get
// the same checks as POST (including the faculty lookup) before saving.
app.put('/api/courses/:id', findCourse, (req, res) => {
  const { errors, course } = validateCourse(req.body || {});
  if (errors.length > 0) return res.status(400).send({ errors });

  checkFacultyExists(course.facID, (err, exists) => {
    if (err) return res.status(500).send({ error: err.message });
    if (!exists) return res.status(400).send({ errors: [`No faculty member found with facID ${course.facID}.`] });

    const id = req.course.courseID;
    const sql = "UPDATE courses SET courseNumber = ?, courseName = ?, facID = ?, enrollLimit = ? WHERE courseID = ?";
    dbCon.query(sql, [course.courseNumber, course.courseName, course.facID, course.enrollLimit, id], (err) => {
      if (err) return res.status(500).send({ error: err.message });
      res.send({ courseID: id, ...course });
    });
  });
});

// DELETE - findCourse confirms the id exists, then the row is removed.
app.delete('/api/courses/:id', findCourse, (req, res) => {
  dbCon.query("DELETE FROM courses WHERE courseID = ?", [req.course.courseID], (err) => {
    if (err) return res.status(500).send({ error: err.message });
    res.send({ message: "Course deleted.", course: req.course });
  });
});

// ------------------------------------------------------------------
// Enrollment service (Beyond Exceptional, 4.0)
// ------------------------------------------------------------------
/*
 * WHY THIS SECTION USES async/await
 *   Saving an enrollment takes several database checks in a row (does the
 *   student exist? the course? is it a duplicate? is the course full?).
 *   With callbacks, each check would be nested one level deeper than the
 *   last. dbCon.promise() gives the same connection a version of query()
 *   that returns a Promise, so we can "await" each step and read the code
 *   top to bottom. It answers with [rows, fields]; we only need rows, so
 *   we write: const [rows] = await db.query(...).
 *   try/catch turns any database error into a JSON 500 response.
 */
const db = dbCon.promise();

/*
 * Every enrollment read uses this SELECT. An enrollment row only holds
 * two ids, so three JOINs look up the student's name, the course's
 * details and the course's teacher, and return them all in one row.
 */
const ENROLLMENT_SELECT = `
  SELECT e.enrollID,
         e.stuID, s.firstName AS studentFirstName, s.lastName AS studentLastName,
         e.courseID, c.courseNumber, c.courseName,
         c.facID, f.firstName AS facultyFirstName, f.lastName AS facultyLastName
  FROM enrollments e
  JOIN students s ON e.stuID = s.stuID
  JOIN courses  c ON e.courseID = c.courseID
  JOIN faculty  f ON c.facID = f.facID`;

// Same job as findStudent, for enrollments. Saves the row on req.enrollment.
async function findEnrollment(req, res, next) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) {
    return res.status(400).send({ error: "Enrollment id must be a positive whole number." });
  }

  try {
    const [rows] = await db.query(ENROLLMENT_SELECT + " WHERE e.enrollID = ?", [id]);
    if (rows.length === 0) {
      return res.status(404).send({ error: `No enrollment found with id ${id}.` });
    }
    req.enrollment = rows[0];
    next();
  } catch (err) {
    res.status(500).send({ error: err.message });
  }
}

/*
 * Runs every rule an enrollment must pass before it is saved (POST) or
 * changed (PUT). currentId is the enrollment being updated, or 0 when
 * creating, so an enrollment never counts as a duplicate of itself.
 * Returns either { status, body } describing the problem to send back,
 * or { enrollment: { stuID, courseID } } when everything is fine.
 *
 *   400 - stuID or courseID missing, not a number, or not in its table
 *   409 - the student is already in that course (no duplicates), or the
 *         course has reached its enrollment limit
 */
async function checkEnrollment(body, currentId) {
  const stuID = toPositiveInt(body.stuID);
  const courseID = toPositiveInt(body.courseID);
  const errors = [];
  if (stuID === null) errors.push("stuID is required and must be a positive whole number.");
  if (courseID === null) errors.push("courseID is required and must be a positive whole number.");
  if (errors.length > 0) return { status: 400, body: { errors } };

  // Referential integrity: both ids must point at real records.
  const [students] = await db.query("SELECT stuID FROM students WHERE stuID = ?", [stuID]);
  if (students.length === 0) errors.push(`No student found with stuID ${stuID}.`);
  const [courses] = await db.query("SELECT courseNumber, enrollLimit FROM courses WHERE courseID = ?", [courseID]);
  if (courses.length === 0) errors.push(`No course found with courseID ${courseID}.`);
  if (errors.length > 0) return { status: 400, body: { errors } };

  // No duplicate enrollments: is this student already in this course?
  const [duplicates] = await db.query(
    "SELECT enrollID FROM enrollments WHERE stuID = ? AND courseID = ? AND enrollID <> ?",
    [stuID, courseID, currentId]
  );
  if (duplicates.length > 0) {
    return { status: 409, body: { error: `Student ${stuID} is already enrolled in ${courses[0].courseNumber} (enrollment ${duplicates[0].enrollID}).` } };
  }

  // Enrollment limit: count the seats already taken (not counting this
  // enrollment itself when it's being updated). NULL limit = no limit.
  const limit = courses[0].enrollLimit;
  if (limit !== null) {
    const [[{ taken }]] = await db.query(
      "SELECT COUNT(*) AS taken FROM enrollments WHERE courseID = ? AND enrollID <> ?",
      [courseID, currentId]
    );
    if (taken >= limit) {
      return { status: 409, body: { error: `${courses[0].courseNumber} is full (${taken} of ${limit} seats taken).` } };
    }
  }

  return { enrollment: { stuID, courseID } };
}

/*
 * Safety net for the rare case where two requests race past
 * checkEnrollment at the same moment: MySQL's own UNIQUE and FOREIGN KEY
 * rules then reject the save, and this turns their error codes into the
 * same friendly responses instead of a 500.
 */
function sendSaveError(res, err) {
  if (err.code === 'ER_DUP_ENTRY') {
    return res.status(409).send({ error: "That student is already enrolled in that course." });
  }
  if (err.code === 'ER_NO_REFERENCED_ROW_2') {
    return res.status(400).send({ errors: ["The student or course no longer exists."] });
  }
  res.status(500).send({ error: err.message });
}

// READ ALL - every enrollment, grouped by course, then student name.
app.get('/api/enrollments', async (req, res) => {
  try {
    const [rows] = await db.query(ENROLLMENT_SELECT + " ORDER BY c.courseNumber, s.lastName, s.firstName");
    res.send(rows);
  } catch (err) {
    res.status(500).send({ error: err.message });
  }
});

// READ ONE - findEnrollment already looked it up.
app.get('/api/enrollments/:id', findEnrollment, (req, res) => {
  res.send(req.enrollment);
});

// CREATE - enroll a student in a course, after every rule passes.
app.post('/api/enrollments', async (req, res) => {
  try {
    const check = await checkEnrollment(req.body || {}, 0);
    if (check.status) return res.status(check.status).send(check.body);

    const { stuID, courseID } = check.enrollment;
    const [result] = await db.query("INSERT INTO enrollments (stuID, courseID) VALUES (?, ?)", [stuID, courseID]);
    // Read the new row back so the reply includes the names, like GET does.
    const [rows] = await db.query(ENROLLMENT_SELECT + " WHERE e.enrollID = ?", [result.insertId]);
    res.status(201).send(rows[0]);
  } catch (err) {
    sendSaveError(res, err);
  }
});

// UPDATE - move an enrollment to a different student and/or course.
app.put('/api/enrollments/:id', findEnrollment, async (req, res) => {
  try {
    const id = req.enrollment.enrollID;
    const check = await checkEnrollment(req.body || {}, id);
    if (check.status) return res.status(check.status).send(check.body);

    const { stuID, courseID } = check.enrollment;
    await db.query("UPDATE enrollments SET stuID = ?, courseID = ? WHERE enrollID = ?", [stuID, courseID, id]);
    const [rows] = await db.query(ENROLLMENT_SELECT + " WHERE e.enrollID = ?", [id]);
    res.send(rows[0]);
  } catch (err) {
    sendSaveError(res, err);
  }
});

// DELETE - remove one enrollment (the student drops the course).
app.delete('/api/enrollments/:id', findEnrollment, async (req, res) => {
  try {
    await db.query("DELETE FROM enrollments WHERE enrollID = ?", [req.enrollment.enrollID]);
    res.send({ message: "Enrollment deleted.", enrollment: req.enrollment });
  } catch (err) {
    res.status(500).send({ error: err.message });
  }
});

// STUDENT SCHEDULE - every course one student is enrolled in.
// Answers { student: {...}, courses: [enrollment rows] }.
app.get('/api/students/:id/courses', findStudent, async (req, res) => {
  try {
    const [rows] = await db.query(ENROLLMENT_SELECT + " WHERE e.stuID = ? ORDER BY c.courseNumber", [req.student.stuID]);
    res.send({ student: req.student, courses: rows });
  } catch (err) {
    res.status(500).send({ error: err.message });
  }
});

// COURSE ROSTER - every student enrolled in one course. req.course
// (from findCourse) already includes the teacher's name and seat count.
// Answers { course: {...}, students: [enrollment rows] }.
app.get('/api/courses/:id/students', findCourse, async (req, res) => {
  try {
    const [rows] = await db.query(ENROLLMENT_SELECT + " WHERE e.courseID = ? ORDER BY s.lastName, s.firstName", [req.course.courseID]);
    res.send({ course: req.course, students: rows });
  } catch (err) {
    res.status(500).send({ error: err.message });
  }
});

// FACULTY ROSTER - every student in every course one faculty member
// teaches, sorted by course and then student, so the rows read like one
// roster per course. Answers { faculty: {...}, enrollments: [rows] }.
app.get('/api/faculty/:id/roster', findFaculty, async (req, res) => {
  try {
    const [rows] = await db.query(
      ENROLLMENT_SELECT + " WHERE c.facID = ? ORDER BY c.courseNumber, s.lastName, s.firstName",
      [req.faculty.facID]
    );
    res.send({ faculty: req.faculty, enrollments: rows });
  } catch (err) {
    res.status(500).send({ error: err.message });
  }
});

// ------------------------------------------------------------------
// Start the server
// ------------------------------------------------------------------
const port = process.env.PORT || 3000;
app.listen(port, () => console.log(`Listening on port ${port}...`));
