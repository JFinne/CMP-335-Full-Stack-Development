/*
 * courses.js - Behavior for courses.html
 * ==================================================================
 * Connects the Course page to the back-end:
 *
 *   Page opens            -> GET /api/faculty            (fill both dropdowns)
 *                         -> GET /api/courses            (fill the table)
 *   "Show courses for"    -> GET /api/faculty/:id/courses (one member's schedule)
 *   "Find" button         -> GET /api/courses/:id
 *   Form, adding          -> POST /api/courses
 *   Form, editing         -> PUT /api/courses/:id
 *   Delete + confirm      -> DELETE /api/courses/:id
 *
 * WHY A DROPDOWN FOR FACULTY
 *   A course's facID must belong to a real faculty member. Filling a
 *   <select> from GET /api/faculty means the user can only pick people
 *   who exist, so that mistake is (almost) impossible. The back-end still
 *   checks, in case someone was deleted after the page loaded.
 *
 * The overall pattern (edit mode, two layers of validation) is the same
 * as students.js, which explains it in more detail.
 */

// ------------------------------------------------------------------
// Page elements
// ------------------------------------------------------------------
const courseForm = document.getElementById('courseForm');
const formTitle = document.getElementById('formTitle');
const courseNumberInput = document.getElementById('courseNumber');
const courseNameInput = document.getElementById('courseName');
const facultySelect = document.getElementById('facID');
const enrollLimitInput = document.getElementById('enrollLimit');
const saveButton = document.getElementById('saveButton');
const cancelButton = document.getElementById('cancelButton');

const findForm = document.getElementById('findForm');
const findIdInput = document.getElementById('findId');
const filterSelect = document.getElementById('filterFaculty');
const showAllButton = document.getElementById('showAllButton');
const tableTitle = document.getElementById('tableTitle');
const tableBody = document.getElementById('courseTableBody');

const deleteModal = new bootstrap.Modal(document.getElementById('deleteModal'));
const deleteModalText = document.getElementById('deleteModalText');
const confirmDeleteButton = document.getElementById('confirmDeleteButton');

// null = adding a new course; a courseID = editing that course.
let editingId = null;
let courseToDelete = null;

// ------------------------------------------------------------------
// Small display helpers
// ------------------------------------------------------------------

// "CMP335 – Full-Stack Development", or just "CMP335" if there's no name.
function courseLabel(course) {
  return course.courseName ? `${course.courseNumber} – ${course.courseName}` : course.courseNumber;
}

// Course rows from the API include the teacher's name (the back-end JOINs it in).
function facultyName(course) {
  return `${course.facultyFirstName} ${course.facultyLastName}`;
}

// ------------------------------------------------------------------
// Faculty dropdowns
// ------------------------------------------------------------------

/*
 * Fills the form's Faculty dropdown and the "Show courses for" dropdown
 * with every faculty member, e.g. "Hopper, Grace (ID 3)". Each <option>'s
 * value is the facID, which is what gets sent to the API.
 */
async function loadFacultyOptions() {
  const result = await apiRequest('GET', '/faculty');
  if (!result.ok) return showAlert(errorText(result.data), 'danger');

  // Keep the first placeholder option ("Choose…" / "All faculty"), drop the rest.
  facultySelect.length = 1;
  filterSelect.length = 1;

  for (const member of result.data) {
    const text = `${member.lastName}, ${member.firstName} (ID ${member.facID})`;
    facultySelect.add(new Option(text, member.facID));
    filterSelect.add(new Option(text, member.facID));
  }

  if (result.data.length === 0) {
    showAlert('There are no faculty members yet. Add one on the Faculty page before creating courses.', 'info');
  }
}

// ------------------------------------------------------------------
// Showing courses in the table
// ------------------------------------------------------------------

function renderTable(courses, emptyMessage = 'No courses yet. Add one with the form.') {
  tableBody.replaceChildren();

  if (courses.length === 0) {
    const row = document.createElement('tr');
    const cell = makeCell(emptyMessage);
    cell.colSpan = 6;
    cell.className = 'text-center text-body-secondary py-4';
    row.append(cell);
    tableBody.append(row);
    return;
  }

  for (const course of courses) {
    const row = document.createElement('tr');
    if (course.courseID === editingId) row.classList.add('editing');

    const actions = document.createElement('td');
    actions.className = 'actions justify-content-end';
    actions.append(
      // Opens the Enrollments page showing who is enrolled in this course.
      makeButton('Roster', 'btn-outline-secondary', () => {
        window.location.href = `enrollments.html?courseID=${course.courseID}`;
      }),
      makeButton('Edit', 'btn-outline-primary', () => startEditing(course)),
      makeButton('Delete', 'btn-outline-danger', () => askToDelete(course))
    );

    row.append(
      makeCell(course.courseID),
      makeCell(course.courseNumber),
      makeCell(course.courseName),
      makeCell(facultyName(course)),
      // Seats: "12 / 30" with a limit, or just "12" when there's no limit.
      makeCell(course.enrollLimit === null ? course.enrolledCount : `${course.enrolledCount} / ${course.enrollLimit}`),
      actions
    );
    tableBody.append(row);
  }
}

/*
 * Fills the table based on the "Show courses for" dropdown:
 *   "All faculty"     -> GET /api/courses
 *   a faculty member  -> GET /api/faculty/:id/courses (their schedule)
 */
async function loadCourses() {
  findIdInput.value = '';
  setFieldError(findIdInput, '');
  const facID = filterSelect.value;

  if (facID === '') {
    showAllButton.classList.add('d-none');
    const result = await apiRequest('GET', '/courses');
    if (!result.ok) return showAlert(errorText(result.data), 'danger');
    tableTitle.textContent = `All courses (${result.data.length})`;
    return renderTable(result.data);
  }

  showAllButton.classList.remove('d-none');
  const result = await apiRequest('GET', `/faculty/${facID}/courses`);
  if (!result.ok) {
    // e.g. 404 if that faculty member was deleted in another tab.
    showAlert(errorText(result.data), 'warning');
    filterSelect.value = '';
    return loadCourses();
  }

  // The schedule endpoint returns { faculty: {...}, courses: [...] }.
  const { faculty, courses } = result.data;
  const name = `${faculty.firstName} ${faculty.lastName}`;
  tableTitle.textContent = `Schedule for ${name} (${courses.length} course${courses.length === 1 ? '' : 's'})`;
  renderTable(courses, `${name} isn't assigned to any courses yet.`);
}

filterSelect.addEventListener('change', () => {
  clearAlert();
  loadCourses();
});

showAllButton.addEventListener('click', () => {
  clearAlert();
  filterSelect.value = '';
  loadCourses();
});

// ------------------------------------------------------------------
// Find by ID (GET one)
// ------------------------------------------------------------------

findForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearAlert();

  const idText = findIdInput.value.trim();
  if (!isPositiveInt(idText)) {
    setFieldError(findIdInput, 'Enter a course ID: a whole number of 1 or more.');
    return;
  }
  setFieldError(findIdInput, '');

  const result = await apiRequest('GET', `/courses/${idText}`);
  if (!result.ok) {
    const color = result.status === 404 ? 'warning' : 'danger';
    return showAlert(errorText(result.data), color);
  }

  filterSelect.value = '';
  tableTitle.textContent = `Course #${result.data.courseID}`;
  showAllButton.classList.remove('d-none');
  renderTable([result.data]);
});

// ------------------------------------------------------------------
// Add / Edit form (POST and PUT)
// ------------------------------------------------------------------

/*
 * Checks the form and marks problems in red. Returns the values to send,
 * or null if something needs fixing. facID and enrollLimit are sent as
 * numbers; a blank limit is sent as null (no limit).
 */
function readForm() {
  const courseNumber = courseNumberInput.value.trim();
  const courseName = courseNameInput.value.trim();
  const facID = facultySelect.value;
  const limitText = enrollLimitInput.value.trim();
  const limitOk = limitText === '' || isPositiveInt(limitText);

  setFieldError(courseNumberInput, courseNumber ? '' : 'Course number is required.');
  setFieldError(facultySelect, facID ? '' : 'Choose the faculty member teaching this course.');
  setFieldError(enrollLimitInput, limitOk ? '' : 'Enter a whole number of 1 or more, or leave it blank.');

  if (!courseNumber || !facID || !limitOk) return null;
  return {
    courseNumber,
    courseName,
    facID: Number(facID),
    enrollLimit: limitText === '' ? null : Number(limitText)
  };
}

function resetForm() {
  editingId = null;
  courseForm.reset();
  [courseNumberInput, courseNameInput, facultySelect, enrollLimitInput].forEach((input) => setFieldError(input, ''));
  formTitle.textContent = 'Add a course';
  saveButton.textContent = 'Add course';
  cancelButton.classList.add('d-none');
  tableBody.querySelectorAll('tr.editing').forEach((row) => row.classList.remove('editing'));
}

// Called by a row's Edit button: copies that course into the form.
function startEditing(course) {
  resetForm();
  editingId = course.courseID;
  courseNumberInput.value = course.courseNumber;
  courseNameInput.value = course.courseName || '';
  // Option values are strings, so match using the facID as a string.
  facultySelect.value = String(course.facID);
  enrollLimitInput.value = course.enrollLimit ?? '';

  formTitle.textContent = `Edit course #${course.courseID}`;
  saveButton.textContent = 'Save changes';
  cancelButton.classList.remove('d-none');

  for (const row of tableBody.rows) {
    if (row.cells[0].textContent === String(course.courseID)) row.classList.add('editing');
  }
  courseNumberInput.focus();
}

courseForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearAlert();

  const course = readForm();
  if (!course) return;

  const result = editingId === null
    ? await apiRequest('POST', '/courses', course)
    : await apiRequest('PUT', `/courses/${editingId}`, course);

  if (!result.ok) return showAlert(errorText(result.data), 'danger');

  const verb = editingId === null ? 'Added' : 'Updated';
  showAlert(`${verb} ${courseLabel(result.data)} (ID ${result.data.courseID}).`, 'success');
  resetForm();
  loadCourses();
});

cancelButton.addEventListener('click', () => {
  resetForm();
  clearAlert();
});

// ------------------------------------------------------------------
// Delete (with a confirmation pop-up first)
// ------------------------------------------------------------------

function askToDelete(course) {
  courseToDelete = course;
  deleteModalText.textContent = `Delete ${courseLabel(course)} (ID ${course.courseID})? ` +
    `Its ${course.enrolledCount} enrollment(s) will be removed too. This can't be undone.`;
  deleteModal.show();
}

confirmDeleteButton.addEventListener('click', async () => {
  const course = courseToDelete;
  deleteModal.hide();
  clearAlert();

  const result = await apiRequest('DELETE', `/courses/${course.courseID}`);
  if (!result.ok) return showAlert(errorText(result.data), 'danger');

  if (editingId === course.courseID) resetForm();
  showAlert(`Deleted ${courseLabel(course)} (ID ${course.courseID}).`, 'success');
  loadCourses();
});

// ------------------------------------------------------------------
// Start: load the faculty dropdowns first (the table needs the filter
// ready), then pick up ?facID=... from the address bar if it's there.
// ------------------------------------------------------------------
async function start() {
  await loadFacultyOptions();

  const requested = new URLSearchParams(window.location.search).get('facID');
  if (requested && [...filterSelect.options].some((option) => option.value === requested)) {
    filterSelect.value = requested;
  }
  loadCourses();
}
start();
