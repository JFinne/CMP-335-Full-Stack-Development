/*
 * faculty.js - Behavior for faculty.html
 * ==================================================================
 * Works exactly like students.js, but for the /api/faculty endpoints:
 *
 *   Page opens          -> GET /api/faculty        (fill the table)
 *   "Find" button       -> GET /api/faculty/:id    (show one member)
 *   Form, adding        -> POST /api/faculty       (create)
 *   Form, editing       -> PUT /api/faculty/:id    (update)
 *   Delete + confirm    -> DELETE /api/faculty/:id (remove)
 *
 * TWO DIFFERENCES FROM THE STUDENT PAGE
 *   1. Each row has a "Schedule" button that opens courses.html filtered
 *      to that faculty member's courses (courses.html?facID=3), and a
 *      "Roster" button that opens enrollments.html listing every student
 *      in those courses (enrollments.html?facID=3).
 *   2. The back-end refuses to delete a faculty member who still teaches
 *      a course, answering 409 Conflict with the list of those courses.
 *      The delete handler shows that list so the user knows what to
 *      reassign or delete first.
 *
 * See students.js for the full explanation of validation and edit mode.
 * Helpers like apiRequest, showAlert and makeCell come from api.js.
 */

// ------------------------------------------------------------------
// Grab the page elements once, by their id="..." in faculty.html.
// ------------------------------------------------------------------
const facultyForm = document.getElementById('facultyForm');
const formTitle = document.getElementById('formTitle');
const lastNameInput = document.getElementById('lastName');
const firstNameInput = document.getElementById('firstName');
const emailInput = document.getElementById('facultyEmail');
const saveButton = document.getElementById('saveButton');
const cancelButton = document.getElementById('cancelButton');

const findForm = document.getElementById('findForm');
const findIdInput = document.getElementById('findId');
const showAllButton = document.getElementById('showAllButton');
const tableTitle = document.getElementById('tableTitle');
const tableBody = document.getElementById('facultyTableBody');

const deleteModal = new bootstrap.Modal(document.getElementById('deleteModal'));
const deleteModalText = document.getElementById('deleteModalText');
const confirmDeleteButton = document.getElementById('confirmDeleteButton');

// null = adding a new faculty member; a facID = editing that member.
let editingId = null;
// The faculty member waiting for the user to confirm the delete pop-up.
let memberToDelete = null;

// ------------------------------------------------------------------
// Showing faculty in the table
// ------------------------------------------------------------------

// Rebuilds the table body from a list of faculty objects.
function renderTable(members) {
  tableBody.replaceChildren();

  if (members.length === 0) {
    const row = document.createElement('tr');
    const cell = makeCell('No faculty members yet. Add one with the form.');
    cell.colSpan = 5;
    cell.className = 'text-center text-body-secondary py-4';
    row.append(cell);
    tableBody.append(row);
    return;
  }

  for (const member of members) {
    const row = document.createElement('tr');
    if (member.facID === editingId) row.classList.add('editing');

    const actions = document.createElement('td');
    actions.className = 'actions justify-content-end';
    actions.append(
      // Opens the Courses page showing only this member's courses.
      makeButton('Schedule', 'btn-outline-secondary', () => {
        window.location.href = `courses.html?facID=${member.facID}`;
      }),
      // Opens the Enrollments page listing every student in their courses.
      makeButton('Roster', 'btn-outline-secondary', () => {
        window.location.href = `enrollments.html?facID=${member.facID}`;
      }),
      makeButton('Edit', 'btn-outline-primary', () => startEditing(member)),
      makeButton('Delete', 'btn-outline-danger', () => askToDelete(member))
    );

    row.append(
      makeCell(member.facID),
      makeCell(member.lastName),
      makeCell(member.firstName),
      makeCell(member.facultyEmail),
      actions
    );
    tableBody.append(row);
  }
}

// GET all: loads every faculty member into the table.
async function loadFaculty() {
  const result = await apiRequest('GET', '/faculty');
  if (!result.ok) return showAlert(errorText(result.data), 'danger');

  tableTitle.textContent = `All faculty (${result.data.length})`;
  findIdInput.value = '';
  setFieldError(findIdInput, '');
  showAllButton.classList.add('d-none');
  renderTable(result.data);
}

// ------------------------------------------------------------------
// Find by ID (GET one)
// ------------------------------------------------------------------

findForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearAlert();

  const idText = findIdInput.value.trim();
  if (!isPositiveInt(idText)) {
    setFieldError(findIdInput, 'Enter a faculty ID: a whole number of 1 or more.');
    return;
  }
  setFieldError(findIdInput, '');

  const result = await apiRequest('GET', `/faculty/${idText}`);
  if (!result.ok) {
    const color = result.status === 404 ? 'warning' : 'danger';
    return showAlert(errorText(result.data), color);
  }

  tableTitle.textContent = `Faculty member #${result.data.facID}`;
  showAllButton.classList.remove('d-none');
  renderTable([result.data]);
});

showAllButton.addEventListener('click', () => {
  clearAlert();
  loadFaculty();
});

// ------------------------------------------------------------------
// Add / Edit form (POST and PUT)
// ------------------------------------------------------------------

// Checks the form fields; returns the values to send, or null if invalid.
function readForm() {
  const lastName = lastNameInput.value.trim();
  const firstName = firstNameInput.value.trim();
  const facultyEmail = emailInput.value.trim();

  setFieldError(lastNameInput, lastName ? '' : 'Last name is required.');
  setFieldError(firstNameInput, firstName ? '' : 'First name is required.');
  setFieldError(emailInput, emailInput.validity.typeMismatch ? 'Enter a valid email, or leave it blank.' : '');

  if (!lastName || !firstName || emailInput.validity.typeMismatch) return null;
  return { lastName, firstName, facultyEmail };
}

// Puts the form back into "add" mode with empty fields.
function resetForm() {
  editingId = null;
  facultyForm.reset();
  [lastNameInput, firstNameInput, emailInput].forEach((input) => setFieldError(input, ''));
  formTitle.textContent = 'Add a faculty member';
  saveButton.textContent = 'Add faculty member';
  cancelButton.classList.add('d-none');
  tableBody.querySelectorAll('tr.editing').forEach((row) => row.classList.remove('editing'));
}

// Called by a row's Edit button: copies that faculty member into the form.
function startEditing(member) {
  resetForm();
  editingId = member.facID;
  lastNameInput.value = member.lastName;
  firstNameInput.value = member.firstName;
  emailInput.value = member.facultyEmail || '';

  formTitle.textContent = `Edit faculty member #${member.facID}`;
  saveButton.textContent = 'Save changes';
  cancelButton.classList.remove('d-none');

  for (const row of tableBody.rows) {
    if (row.cells[0].textContent === String(member.facID)) row.classList.add('editing');
  }
  lastNameInput.focus();
}

facultyForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearAlert();

  const member = readForm();
  if (!member) return;

  const result = editingId === null
    ? await apiRequest('POST', '/faculty', member)
    : await apiRequest('PUT', `/faculty/${editingId}`, member);

  if (!result.ok) return showAlert(errorText(result.data), 'danger');

  const saved = result.data;
  const verb = editingId === null ? 'Added' : 'Updated';
  showAlert(`${verb} ${saved.firstName} ${saved.lastName} (ID ${saved.facID}).`, 'success');
  resetForm();
  loadFaculty();
});

cancelButton.addEventListener('click', () => {
  resetForm();
  clearAlert();
});

// ------------------------------------------------------------------
// Delete (with a confirmation pop-up first)
// ------------------------------------------------------------------

function askToDelete(member) {
  memberToDelete = member;
  deleteModalText.textContent =
    `Delete ${member.firstName} ${member.lastName} (ID ${member.facID})? This can't be undone.`;
  deleteModal.show();
}

confirmDeleteButton.addEventListener('click', async () => {
  const member = memberToDelete;
  deleteModal.hide();
  clearAlert();

  const result = await apiRequest('DELETE', `/faculty/${member.facID}`);

  // 409 Conflict: this member still teaches courses. The back-end sends
  // the list, e.g. courses: [{ courseNumber: "CMP335", ... }], so name them.
  if (result.status === 409) {
    const courseList = (result.data.courses || []).map((c) => c.courseNumber).join(', ');
    const message = courseList
      ? `Can't delete ${member.firstName} ${member.lastName}: they're still assigned to ${courseList}. Reassign or delete those courses first.`
      : errorText(result.data);
    return showAlert(message, 'warning');
  }
  if (!result.ok) return showAlert(errorText(result.data), 'danger');

  if (editingId === member.facID) resetForm();
  showAlert(`Deleted ${member.firstName} ${member.lastName} (ID ${member.facID}).`, 'success');
  loadFaculty();
});

// ------------------------------------------------------------------
// Start: fill the table as soon as the page loads.
// ------------------------------------------------------------------
loadFaculty();
