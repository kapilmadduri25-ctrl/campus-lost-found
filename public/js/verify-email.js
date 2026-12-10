/** Confirms an email address from the link in the message. */
import { api } from './api.js';
import { mountHeader, setYear, refreshSession } from './common.js';
import { showFormErrors, qs } from './ui.js';

mountHeader();
setYear();

const errorBox = document.getElementById('form-errors');
const okBox = document.getElementById('verify-ok');

const token = qs('token');

(async () => {
  if (!token) {
    showFormErrors(errorBox, { message: 'This link is missing its token. Open the link from your email again.' });
    return;
  }

  try {
    const data = await api('/api/v1/auth/verify-email', { method: 'POST', body: { token } });
    okBox.hidden = false;
    okBox.classList.remove('hidden');
    okBox.textContent = data.message || 'Your email address is confirmed.';
    // update the cached profile here too, so returning to the dashboard shows it confirmed
    await refreshSession();
  } catch (err) {
    showFormErrors(errorBox, err);
  }
})();
