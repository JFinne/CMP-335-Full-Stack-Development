/*
 * enrollments.js - Behavior for enrollments.html
 * ==================================================================
 * Connects the Enrollment page to the back-end:
 *
 *   Page opens         -> GET /api/students, /api/courses, /api/faculty
 *                         (fill the form and "Show" dropdowns)
 *                      -> one of the table views below
 *   "Show" dropdown    -> GET /api/enrollments              (all)
 *                         GET /api/students/:id/courses     (student schedule)
 *                         GET /api/courses/:id/students     (course roster)
 *                         GET /api/faculty/:id/roster       (faculty roster)
 *   "Find" button      -> GET /api/enrollments/:id
 *   Form, adding       -> POST /api/enrollments
 *   Form, editing      -> PUT /api/enrollments/:id
 *   Drop + confirm     -> DELETE /api/enrollments/:id
 *
 * RULES THE BACK-END ENFORCES (and this page explains when they fail)
 *   - the student and the course must exist (400)
 *   - a student can't be enrolled in the same course twice (409)
 *   - a course can't go over its enrollment limit (409)
 * The course dropdown shows seats taken, e.g. "(12/30)", and marks full
 * courses, so most of these are visible before you even click Enroll.
 *
 * The overall pattern (edit mode, two layers of validation) is the same
 * as students.js, which explains it in more detail.
 */

// ------------------------------------------------------------------
// Page elements
// ------------------------------------------------------------------
const enrollmentForm = document.getElementById('enrollmentForm');
const formTitle = document.getElementById('formTitle');
const studentSelect = document.getElementById('stuID');
const courseSelect = document.getElementById('courseID');
const saveButton = document.getElementById('saveButton');
const cancelButton = document.getElementById('cancelButton');

const findForm = document.getElementById('findForm');
const findIdInput = document.getElementById('findId');
const viewSelect = document.getElementById('viewSelect');
const studentViews = document.getElementById('studentViews');
const courseViews = document.getElementById('courseViews');
const facultyViews = document.getElementById('facultyViews');
const showAllButton = document.getElementById('showAllButton');
const tableTitle = document.getElementById('tableTitle');
const tableBody = document.getElementById('enrollmentTableBody');

const deleteModal = new bootstrap.Modal(document.getElementById('deleteModal'));
const deleteModalText = document.getElementById('deleteModalText');
const confirmDeleteButton = document.getElementById('confirmDeleteButton');

// null = enrolling someone new; an enrollID = editing that enrollment.
let editingId = null;
let enrollmentToDrop = null;

// ------------------------------------------------------------------
// Display helpers
// ------------------------------------------------------------------

// "CMP335 – Full-Stack Development", or just "CMP335" if there's no name.
function courseLabel(course) {
  return course.courseName ? `${course.courseNumber} – ${course.courseName}` : course.courseNumber;
}

// "12 of 30 seats" or "12 enrolled (no limit)".
function seatText(course) {
  return course.enrollLimit === null
    ? `${course.enrolledCount} enrolled (no limit)`
    : `${course.enrolledCount} of ${course.enrollLimit} seats`;
}

// "1 course" / "2 courses".
function plural(count, word) {
  return `${count} ${word}${count === 1 ? '' : 's'}`;
}

// ------------------------------------------------------------------
// Dropdowns
// ------------------------------------------------------------------

/*
 * Loads students, courses and faculty at the same time and fills:
 *   - the form's Student and Course dropdowns, and
 *   - the "Show" dropdown's three groups of views.
 * Called on page load and after every save/drop, so the seat counts
 * shown in the course dropdown stay current.
 */
async function loadOptions() {
  const [students, courses, faculty] = await Promise.all([
    apiRequest('GET', '/students'),
    apiRequest('GET', '/courses'),
    apiRequest('GET', '/faculty')
  ]);
  if (!students.ok) return showAlert(errorText(students.data), 'danger');
  if (!courses.ok) return showAlert(errorText(courses.data), 'danger');
  if (!faculty.ok) return showAlert(errorText(faculty.data), 'danger');

  // Remember what was picked so rebuilding the lists doesn't lose it.
  const picked = { student: studentSelect.value, course: courseSelect.value, view: viewSelect.value };

  studentSelect.length = 1;   // keep the "Choose…" placeholder
  courseSelect.length = 1;
  studentViews.replaceChildren();
  courseViews.replaceChildren();
  facultyViews.replaceChildren();

  for (const s of students.data) {
    const name = `${s.lastName}, ${s.firstName}`;
    studentSelect.add(new Option(`${name} (ID ${s.stuID})`, s.stuID));
    studentViews.append(new Option(name, `student:${s.stuID}`));
  }

  for (const c of courses.data) {
    const full = c.enrollLimit !== null && c.enrolledCount >= c.enrollLimit;
    const seats = c.enrollLimit === null ? `${c.enrolledCount} enrolled` : `${c.enrolledCount}/${c.enrollLimit}`;
    courseSelect.add(new Option(`${courseLabel(c)} (${seats}${full ? ', full' : ''})`, c.courseID));
    courseViews.append(new Option(courseLabel(c), `course:${c.courseID}`));
  }

  for (const f of faculty.data) {
    facultyViews.append(new Option(`${f.lastName}, ${f.firstName}`, `faculty:${f.facID}`));
  }

  studentSelect.value = picked.student;
  courseSelect.value = picked.course;
  // If the picked view no longer exists (e.g. that student was deleted),
  // setting it leaves nothing selected, so fall back to "all".
  viewSelect.value = picked.view;
  if (viewSelect.value === '') viewSelect.value = 'all';

  if (students.data.length === 0 || courses.data.length === 0) {
    showAlert('You need at least one student and one course before you can enroll anyone.', 'info');
  }
}

// ------------------------------------------------------------------
// Table
// ------------------------------------------------------------------

function renderTable(enrollments, emptyMessage = 'No enrollments yet. Enroll a student with the form.') {
  tableBody.replaceChildren();

  if (enrollments.length === 0) {
    const row = document.createElement('tr');
    const cell = makeCell(emptyMessage);
    cell.colSpan = 5;
    cell.className = 'text-center text-body-secondary py-4';
    row.append(cell);
    tableBody.append(row);
    return;
  }

  for (const e of enrollments) {
    const row = document.createElement('tr');
    if (e.enrollID === editingId) row.classList.add('editing');

    const actions = document.createElement('td');
    actions.className = 'actions justify-content-end';
    actions.append(
      makeButton('Edit', 'btn-outline-primary', () => startEditing(e)),
      makeButton('Drop', 'btn-outline-danger', () => askToDrop(e))
    );

    row.append(
      makeCell(e.enrollID),
      makeCell(`${e.studentFirstName} ${e.studentLastName}`),
      makeCell(courseLabel(e)),
      makeCell(`${e.facultyFirstName} ${e.facultyLastName}`),
      actions
    );
    tableBody.append(row);
  }
}

/*
 * Fills the table for whatever the "Show" dropdown says. Its value is
 * "all" or "kind:id", e.g. "course:8", which split(':') turns into
 * kind = "course" and id = "8".
 */
async function loadTable() {
  findIdInput.value = '';
  setFieldError(findIdInput, '');
  const [kind, id] = viewSelect.value.split(':');
  showAllButton.classList.toggle('d-none', kind === 'all');

  if (kind === 'all') {
    const result = await apiRequest('GET', '/enrollments');
    if (!result.ok) return showAlert(errorText(result.data), 'danger');
    tableTitle.textContent = `All enrollments (${result.data.length})`;
    return renderTable(result.data);
  }

  // The three views use different endpoints and reply shapes.
  const paths = { student: `/students/${id}/courses`, course: `/courses/${id}/students`, faculty: `/faculty/${id}/roster` };
  const result = await apiRequest('GET', paths[kind]);
  if (!result.ok) {
    showAlert(errorText(result.data), 'warning');
    viewSelect.value = 'all';
    return loadTable();
  }

  if (kind === 'student') {
    // { student: {...}, courses: [...] }
    const { student, courses } = result.data;
    const name = `${student.firstName} ${student.lastName}`;
    tableTitle.textContent = `Schedule for ${name} (${plural(courses.length, 'course')})`;
    renderTable(courses, `${name} isn't enrolled in any courses yet.`);
  } else if (kind === 'course') {
    // { course: {...}, students: [...] }
    const { course, students } = result.data;
    tableTitle.textContent =
      `Roster for ${courseLabel(course)}, taught by ${course.facultyFirstName} ${course.facultyLastName} (${seatText(course)})`;
    renderTable(students, `No one is enrolled in ${course.courseNumber} yet.`);
  } else {
    // { faculty: {...}, enrollments: [...] }
    const { faculty, enrollments } = result.data;
    const name = `${faculty.firstName} ${faculty.lastName}`;
    tableTitle.textContent = `Roster for all of ${name}'s courses (${plural(enrollments.length, 'student enrollment')})`;
    renderTable(enrollments, `No students are enrolled in ${name}'s courses yet.`);
  }
}

viewSelect.addEventListener('change', () => {
  clearAlert();
  loadTable();
});

showAllButton.addEventListener('click', () => {
  clearAlert();
  viewSelect.value = 'all';
  loadTable();
});

// ------------------------------------------------------------------
// Find by ID (GET one)
// ------------------------------------------------------------------

findForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearAlert();

  const idText = findIdInput.value.trim();
  if (!isPositiveInt(idText)) {
    setFieldError(findIdInput, 'Enter an enrollment ID: a whole number of 1 or more.');
    return;
  }
  setFieldError(findIdInput, '');

  const result = await apiRequest('GET', `/enrollments/${idText}`);
  if (!result.ok) {
    const color = result.status === 404 ? 'warning' : 'danger';
    return showAlert(errorText(result.data), color);
  }

  viewSelect.value = 'all';
  tableTitle.textContent = `Enrollment #${result.data.enrollID}`;
  showAllButton.classList.remove('d-none');
  renderTable([result.data]);
});

// ------------------------------------------------------------------
// Enroll / Edit form (POST and PUT)
// ------------------------------------------------------------------

// Checks both dropdowns have a choice; returns { stuID, courseID } or null.
function readForm() {
  const stuID = studentSelect.value;
  const courseID = courseSelect.value;
  setFieldError(studentSelect, stuID ? '' : 'Choose a student.');
  setFieldError(courseSelect, courseID ? '' : 'Choose a course.');
  if (!stuID || !courseID) return null;
  return { stuID: Number(stuID), courseID: Number(courseID) };
}

function resetForm() {
  editingId = null;
  enrollmentForm.reset();
  [studentSelect, courseSelect].forEach((select) => setFieldError(select, ''));
  formTitle.textContent = 'Enroll a student';
  saveButton.textContent = 'Enroll';
  cancelButton.classList.add('d-none');
  tableBody.querySelectorAll('tr.editing').forEach((row) => row.classList.remove('editing'));
}

// Called by a row's Edit button: loads that enrollment into the form.
function startEditing(enrollment) {
  resetForm();
  editingId = enrollment.enrollID;
  studentSelect.value = String(enrollment.stuID);
  courseSelect.value = String(enrollment.courseID);

  formTitle.textContent = `Edit enrollment #${enrollment.enrollID}`;
  saveButton.textContent = 'Save changes';
  cancelButton.classList.remove('d-none');

  for (const row of tableBody.rows) {
    if (row.cells[0].textContent === String(enrollment.enrollID)) row.classList.add('editing');
  }
  studentSelect.focus();
}

enrollmentForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearAlert();

  const enrollment = readForm();
  if (!enrollment) return;

  const result = editingId === null
    ? await apiRequest('POST', '/enrollments', enrollment)
    : await apiRequest('PUT', `/enrollments/${editingId}`, enrollment);

  // 409 means a rule about other data (duplicate or full course): yellow.
  if (!result.ok) return showAlert(errorText(result.data), result.status === 409 ? 'warning' : 'danger');

  const e = result.data;
  const verb = editingId === null ? 'Enrolled' : 'Updated enrollment:';
  showAlert(`${verb} ${e.studentFirstName} ${e.studentLastName} in ${courseLabel(e)} (enrollment ${e.enrollID}).`, 'success');
  resetForm();
  await loadOptions();
  loadTable();
});

cancelButton.addEventListener('click', () => {
  resetForm();
  clearAlert();
});

// ------------------------------------------------------------------
// Drop (DELETE, with a confirmation pop-up first)
// ------------------------------------------------------------------

function askToDrop(enrollment) {
  enrollmentToDrop = enrollment;
  deleteModalText.textContent =
    `Drop ${enrollment.studentFirstName} ${enrollment.studentLastName} from ${courseLabel(enrollment)} (enrollment ${enrollment.enrollID})?`;
  deleteModal.show();
}

confirmDeleteButton.addEventListener('click', async () => {
  const e = enrollmentToDrop;
  deleteModal.hide();
  clearAlert();

  const result = await apiRequest('DELETE', `/enrollments/${e.enrollID}`);
  if (!result.ok) return showAlert(errorText(result.data), 'danger');

  if (editingId === e.enrollID) resetForm();
  showAlert(`Dropped ${e.studentFirstName} ${e.studentLastName} from ${e.courseNumber}.`, 'success');
  await loadOptions();
  loadTable();
});

// ------------------------------------------------------------------
// Start: fill the dropdowns, then pick the starting view from the
// address bar (?stuID=, ?courseID= or ?facID=) if one was given.
// ------------------------------------------------------------------
async function start() {
  await loadOptions();

  const params = new URLSearchParams(window.location.search);
  const requested =
    params.has('stuID') ? `student:${params.get('stuID')}` :
    params.has('courseID') ? `course:${params.get('courseID')}` :
    params.has('facID') ? `faculty:${params.get('facID')}` : 'all';
  viewSelect.value = requested;
  if (viewSelect.value === '') viewSelect.value = 'all';

  loadTable();
}
start();
