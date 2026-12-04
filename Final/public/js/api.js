/*
 * api.js - Shared helpers used by every page of the front-end
 * ==================================================================
 * Each page (students.html, faculty.html, courses.html) loads this file
 * BEFORE its own script, so the functions below are available everywhere.
 * Keeping them in one place means the fetch/alert/validation logic is
 * written once instead of copied into every page.
 *
 *   apiRequest()    - calls the back-end and returns { ok, status, data }
 *   errorText()     - turns an error response into a readable sentence
 *   showAlert()     - shows a green/red/yellow Bootstrap alert at the top
 *   clearAlert()    - removes that alert
 *   isPositiveInt() - checks text like "12" is a whole number of 1 or more
 *   setFieldError() - marks a form field red with a message under it
 *   makeCell()      - builds a <td> for a table row
 *   makeButton()    - builds a small Bootstrap <button>
 *
 * WHY textContent INSTEAD OF innerHTML
 *   Table cells and alerts are filled with element.textContent, which
 *   always treats a value as plain text. If someone saved a name like
 *   "<script>...", innerHTML would run it as code (an XSS attack);
 *   textContent just displays the characters.
 */

// Every API path starts with this. The pages are served by the same Express
// server as the API, so no "http://localhost:3000" part is needed.
const API_BASE = '/api';

/*
 * Sends a request to the back-end and reads the JSON reply.
 *   method - 'GET', 'POST', 'PUT' or 'DELETE'
 *   path   - e.g. '/students' or '/students/3'
 *   body   - (optional) an object to send as JSON for POST and PUT
 * Always returns an object instead of throwing, so callers only need to
 * check result.ok:
 *   { ok: true/false, status: 200/404/..., data: the parsed JSON }
 * status 0 means the server couldn't be reached at all.
 */
async function apiRequest(method, path, body) {
  const options = { method, headers: {} };
  if (body !== undefined) {
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body);
  }

  let response;
  try {
    response = await fetch(API_BASE + path, options);
  } catch (networkError) {
    return { ok: false, status: 0, data: { error: "Couldn't reach the server. Is `node app.js` running?" } };
  }

  // Every route in app.js replies with JSON, but guard against an empty reply.
  let data = null;
  try {
    data = await response.json();
  } catch (parseError) {
    data = null;
  }
  return { ok: response.ok, status: response.status, data };
}

/*
 * The back-end sends errors in two shapes:
 *   { errors: ["lastName is required.", ...] }  - from validation (400)
 *   { error: "No student found with id 9." }     - everything else
 * This returns one sentence for either shape.
 */
function errorText(data) {
  if (data && Array.isArray(data.errors)) return data.errors.join(' ');
  if (data && data.error) return data.error;
  return 'Something went wrong. Please try again.';
}

/*
 * Shows a message in the <div id="alertArea"> at the top of the page.
 * type is a Bootstrap color name: 'success' (green), 'danger' (red),
 * 'warning' (yellow) or 'info' (blue). Only one alert shows at a time.
 */
function showAlert(message, type = 'success') {
  const alert = document.createElement('div');
  alert.className = `alert alert-${type} alert-dismissible fade show`;
  alert.setAttribute('role', 'alert');
  alert.textContent = message;

  // The X button. data-bs-dismiss="alert" makes Bootstrap close it for us.
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'btn-close';
  close.setAttribute('data-bs-dismiss', 'alert');
  close.setAttribute('aria-label', 'Close');
  alert.append(close);

  document.getElementById('alertArea').replaceChildren(alert);
}

function clearAlert() {
  document.getElementById('alertArea').replaceChildren();
}

// True for "1", "42", " 7 "; false for "", "0", "-3", "2.5", "abc".
function isPositiveInt(text) {
  const trimmed = String(text).trim();
  return /^\d+$/.test(trimmed) && Number(trimmed) >= 1;
}

/*
 * Bootstrap shows a field in red when it has the "is-invalid" class, and
 * reveals the <div class="invalid-feedback"> placed next to it.
 * Pass a message to show the error, or an empty string to clear it.
 */
function setFieldError(input, message) {
  input.classList.toggle('is-invalid', Boolean(message));
  const feedback = input.parentElement.querySelector('.invalid-feedback');
  if (feedback) feedback.textContent = message;
}

// Builds a table cell. null/undefined (e.g. no email) shows as a dash.
function makeCell(value) {
  const td = document.createElement('td');
  td.textContent = (value === null || value === undefined || value === '') ? '—' : value;
  return td;
}

// Builds a small button, e.g. makeButton('Edit', 'btn-outline-primary', fn).
function makeButton(label, colorClass, onClick) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `btn btn-sm ${colorClass}`;
  button.textContent = label;
  button.addEventListener('click', onClick);
  return button;
}
