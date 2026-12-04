/*
 * students.js - Behavior for students.html
 * ==================================================================
 * Connects the Student page to the back-end's /api/students endpoints:
 *
 *   Page opens          -> GET /api/students        (fill the table)
 *   "Find" button       -> GET /api/students/:id    (show one student)
 *   Form, adding        -> POST /api/students       (create)
 *   Form, editing       -> PUT /api/students/:id    (update)
 *   Delete + confirm    -> DELETE /api/students/:id (remove)
 *
 * VALIDATION HAPPENS TWICE
 *   1. Here, before sending: required names, email format, and the
 *      "Find" id must be a positive whole number. This gives instant
 *      feedback without a trip to the server.
 *   2. On the back-end, which re-checks everything (anyone could call
 *      the API without this page). If it still rejects a request, its
 *      error message (400, 404, ...) is shown in the red alert.
 *
 * EDIT MODE
 *   The same form is used to add and to edit. The variable editingId
 *   decides which: null means "adding" (POST); a number means "editing
 *   that student" (PUT).
 *
 * Helpers like apiRequest, showAlert and makeCell come from api.js.
 */

// ------------------------------------------------------------------
// Grab the page elements once, by their id="..." in students.html.
// ------------------------------------------------------------------
const studentForm = document.getElementById('studentForm');
const formTitle = document.getElementById('formTitle');
const lastNameInput = document.getElementById('lastName');
const firstNameInput = document.getElementById('firstName');
const emailInput = document.getElementById('studentEmail');
const saveButton = document.getElementById('saveButton');
const cancelButton = document.getElementById('cancelButton');

const findForm = document.getElementById('findForm');
const findIdInput = document.getElementById('findId');
const showAllButton = document.getElementById('showAllButton');
const tableTitle = document.getElementById('tableTitle');
const tableBody = document.getElementById('studentTableBody');

// bootstrap.Modal is provided by the Bootstrap script tag.
const deleteModal = new bootstrap.Modal(document.getElementById('deleteModal'));
const deleteModalText = document.getElementById('deleteModalText');
const confirmDeleteButton = document.getElementById('confirmDeleteButton');

// null = adding a new student; a stuID = editing that student.
let editingId = null;
// The student waiting for the user to confirm the delete pop-up.
let studentToDelete = null;

// ------------------------------------------------------------------
// Showing students in the table
// ------------------------------------------------------------------

/*
 * Rebuilds the table body from a list of student objects, e.g.
 * [{ stuID: 1, lastName: "Finner", firstName: "Jordan", studentEmail: null }].
 */
function renderTable(students) {
  tableBody.replaceChildren();

  if (students.length === 0) {
    const row = document.createElement('tr');
    const cell = makeCell('No students yet. Add one with the form.');
    cell.colSpan = 5;
    cell.className = 'text-center text-body-secondary py-4';
    row.append(cell);
    tableBody.append(row);
    return;
  }

  for (const student of students) {
    const row = document.createElement('tr');
    if (student.stuID === editingId) row.classList.add('editing');

    const actions = document.createElement('td');
    actions.className = 'actions justify-content-end';
    actions.append(
      // Opens the Enrollments page showing this student's course schedule.
      makeButton('Schedule', 'btn-outline-secondary', () => {
        window.location.href = `enrollments.html?stuID=${student.stuID}`;
      }),
      makeButton('Edit', 'btn-outline-primary', () => startEditing(student)),
      makeButton('Delete', 'btn-outline-danger', () => askToDelete(student))
    );

    row.append(
      makeCell(student.stuID),
      makeCell(student.lastName),
      makeCell(student.firstName),
      makeCell(student.studentEmail),
      actions
    );
    tableBody.append(row);
  }
}

// GET all: loads every student into the table.
async function loadStudents() {
  const result = await apiRequest('GET', '/students');
  if (!result.ok) return showAlert(errorText(result.data), 'danger');

  tableTitle.textContent = `All students (${result.data.length})`;
  // Showing everyone again, so clear any old "Find by ID" search.
  findIdInput.value = '';
  setFieldError(findIdInput, '');
  showAllButton.classList.add('d-none');
  renderTable(result.data);
}

// ------------------------------------------------------------------
// Find by ID (GET one)
// ------------------------------------------------------------------

findForm.addEventListener('submit', async (event) => {
  // A form's default action reloads the page; we handle it with fetch instead.
  event.preventDefault();
  clearAlert();

  const idText = findIdInput.value.trim();
  if (!isPositiveInt(idText)) {
    setFieldError(findIdInput, 'Enter a student ID: a whole number of 1 or more.');
    return;
  }
  setFieldError(findIdInput, '');

  const result = await apiRequest('GET', `/students/${idText}`);
  if (!result.ok) {
    // 404 (no such student) is a normal "not found" answer, so use yellow.
    const color = result.status === 404 ? 'warning' : 'danger';
    return showAlert(errorText(result.data), color);
  }

  tableTitle.textContent = `Student #${result.data.stuID}`;
  showAllButton.classList.remove('d-none');
  renderTable([result.data]);
});

showAllButton.addEventListener('click', () => {
  clearAlert();
  loadStudents();
});

// ------------------------------------------------------------------
// Add / Edit form (POST and PUT)
// ------------------------------------------------------------------

/*
 * Checks the form fields and marks any problems in red.
 * Returns the values to send, or null if something needs fixing.
 */
function readForm() {
  const lastName = lastNameInput.value.trim();
  const firstName = firstNameInput.value.trim();
  const studentEmail = emailInput.value.trim();

  setFieldError(lastNameInput, lastName ? '' : 'Last name is required.');
  setFieldError(firstNameInput, firstName ? '' : 'First name is required.');
  // type="email" fields know whether their text looks like an email;
  // validity.typeMismatch is true when it doesn't (e.g. "jordan@").
  setFieldError(emailInput, emailInput.validity.typeMismatch ? 'Enter a valid email, or leave it blank.' : '');

  if (!lastName || !firstName || emailInput.validity.typeMismatch) return null;
  return { lastName, firstName, studentEmail };
}

// Puts the form back into "add" mode with empty fields.
function resetForm() {
  editingId = null;
  studentForm.reset();
  [lastNameInput, firstNameInput, emailInput].forEach((input) => setFieldError(input, ''));
  formTitle.textContent = 'Add a student';
  saveButton.textContent = 'Add student';
  cancelButton.classList.add('d-none');
  tableBody.querySelectorAll('tr.editing').forEach((row) => row.classList.remove('editing'));
}

// Called by a row's Edit button: copies that student into the form.
function startEditing(student) {
  resetForm();
  editingId = student.stuID;
  lastNameInput.value = student.lastName;
  firstNameInput.value = student.firstName;
  emailInput.value = student.studentEmail || '';

  formTitle.textContent = `Edit student #${student.stuID}`;
  saveButton.textContent = 'Save changes';
  cancelButton.classList.remove('d-none');

  // Highlight the row being edited, and move the cursor to the form.
  for (const row of tableBody.rows) {
    if (row.cells[0].textContent === String(student.stuID)) row.classList.add('editing');
  }
  lastNameInput.focus();
}

studentForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearAlert();

  const student = readForm();
  if (!student) return;

  // Adding -> POST to /students. Editing -> PUT to /students/:id.
  const result = editingId === null
    ? await apiRequest('POST', '/students', student)
    : await apiRequest('PUT', `/students/${editingId}`, student);

  if (!result.ok) return showAlert(errorText(result.data), 'danger');

  const saved = result.data;
  const verb = editingId === null ? 'Added' : 'Updated';
  showAlert(`${verb} ${saved.firstName} ${saved.lastName} (ID ${saved.stuID}).`, 'success');
  resetForm();
  loadStudents();
});

cancelButton.addEventListener('click', () => {
  resetForm();
  clearAlert();
});

// ------------------------------------------------------------------
// Delete (with a confirmation pop-up first)
// ------------------------------------------------------------------

// Called by a row's Delete button: asks "are you sure?" first.
function askToDelete(student) {
  studentToDelete = student;
  deleteModalText.textContent =
    `Delete ${student.firstName} ${student.lastName} (ID ${student.stuID})? ` +
    `Any course enrollments they have will be removed too. This can't be undone.`;
  deleteModal.show();
}

confirmDeleteButton.addEventListener('click', async () => {
  const student = studentToDelete;
  deleteModal.hide();
  clearAlert();

  const result = await apiRequest('DELETE', `/students/${student.stuID}`);
  if (!result.ok) return showAlert(errorText(result.data), 'danger');

  // If the deleted student was open in the form, clear the form too.
  if (editingId === student.stuID) resetForm();
  showAlert(`Deleted ${student.firstName} ${student.lastName} (ID ${student.stuID}).`, 'success');
  loadStudents();
});

// ------------------------------------------------------------------
// Start: fill the table as soon as the page loads.
// ------------------------------------------------------------------
loadStudents();
