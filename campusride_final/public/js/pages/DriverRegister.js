// CampusRide — Driver Self-Registration Page
// Pure Username + Password Authentication with 1-Account-Per-Device Enforcement
class DriverRegisterPage {
  static render() {
    const existingDeviceUser = localStorage.getItem('campusride_account_created_driver');

    // DEVICE LOCK SCREEN: Only if a Driver account was actually CREATED from this device
    if (existingDeviceUser) {
      return `
        <div class="min-h-screen flex items-center justify-center p-4 relative z-10">
          <div class="cr-card w-full max-w-md p-6 sm:p-8 animate-fade-in-up text-center space-y-5">
            <div class="w-16 h-16 mx-auto rounded-3xl bg-amber-100 dark:bg-amber-950/60 text-amber-600 flex items-center justify-center text-3xl shadow-lg">
              🚌
            </div>

            <div>
              <h1 class="text-xl font-bold text-slate-900 dark:text-white">Driver Account Already Active</h1>
              <p class="text-xs text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
                CampusRide policy allows <b>maximum 1 Driver account</b> per device. An active driver account is currently linked to this device:
              </p>
              <div class="mt-3 p-3 bg-slate-100 dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700">
                <span class="text-xs font-semibold text-slate-500">Registered Username:</span>
                <div class="font-mono font-bold text-base text-amber-600 dark:text-amber-400">@${existingDeviceUser}</div>
              </div>
            </div>

            <div class="space-y-3 pt-2">
              <button type="button" id="driver-device-signin-btn" class="cr-btn bg-amber-500 hover:bg-amber-400 text-white w-full py-2.5 font-bold shadow-md cursor-pointer">
                Sign In as @${existingDeviceUser}
              </button>

              <button type="button" id="driver-device-delete-btn" class="cr-btn bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-900/50 border border-rose-200 dark:border-rose-900/50 w-full py-2.5 font-bold cursor-pointer text-xs">
                🗑️ Delete @${existingDeviceUser} & Register New Account
              </button>
            </div>

            <p class="text-[11px] text-slate-400">
              Deleting this account removes vehicle bindings and allows registering a new driver.
            </p>
          </div>
        </div>
      `;
    }

    // REGISTRATION FORM: Fresh registration with Username & Password
    return `
      <div class="min-h-screen flex items-center justify-center p-4 relative z-10">
        <div class="cr-card w-full max-w-md p-6 sm:p-8 animate-fade-in-up">
          <!-- Back Button -->
          <div class="mb-4">
            <button type="button" onclick="window.goBack()" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold transition shadow-sm border border-slate-200 dark:border-slate-700 cursor-pointer select-none">
              <span class="text-base font-black">←</span> <span>Back</span>
            </button>
          </div>

          <div class="text-center mb-6">
            <span class="text-3xl">🚌</span>
            <h1 class="text-xl font-bold text-slate-900 dark:text-white mt-2">Create Driver Account</h1>
            <p class="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Register your driver credentials and vehicle for campus transit & parent updates.
            </p>
          </div>

          <form id="driver-reg-form" class="space-y-4" autocomplete="off">
            <div>
              <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Full Driver Name (First & Last Name)</label>
              <input type="text" id="driver-name" required class="cr-input" placeholder="e.g. Ramu Chandan" autocomplete="off" autocorrect="off" spellcheck="false" data-lpignore="true" />
              <p class="text-[10px] text-slate-400 mt-0.5">Please enter both your first name and last name.</p>
            </div>

            <div>
              <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Choose Username</label>
              <input type="text" id="driver-username" required minlength="3" class="cr-input" placeholder="e.g. Ramesh2026 or driverXYZ" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" data-lpignore="true" />
              <p class="text-[10px] text-slate-400 mt-0.5">Used to log in to the Driver App on this device.</p>
            </div>

            <div>
              <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Mobile Phone (10 Digits)</label>
              <input type="tel" id="driver-phone" required class="cr-input" placeholder="9876543210" pattern="[0-9]{10}" autocomplete="off" autocorrect="off" spellcheck="false" data-lpignore="true" />
            </div>

            <div>
              <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Password</label>
              <div class="relative flex items-center">
                <input type="password" id="driver-password" required minlength="6" class="cr-input pr-11" placeholder="••••••••" autocomplete="one-time-code" autocorrect="off" autocapitalize="off" spellcheck="false" data-lpignore="true" />
                <button type="button" id="toggle-driver-password" class="absolute right-2.5 p-1 text-base text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white cursor-pointer select-none">
                  👁️
                </button>
              </div>
            </div>

            <div>
              <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">4-Digit Security PIN (Quick Device Unlock)</label>
              <div class="relative flex items-center">
                <input type="password" id="driver-pin" required pattern="[0-9]{4}" maxlength="4" inputmode="numeric" class="cr-input font-mono font-bold tracking-widest text-center text-base pr-11" placeholder="••••" autocomplete="off" />
                <button type="button" id="toggle-driver-pin" class="absolute right-2.5 p-1 text-base text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white cursor-pointer select-none" title="Toggle PIN visibility">
                  👁️
                </button>
              </div>
              <p class="text-[10px] text-slate-400 mt-0.5">Set a 4-digit PIN (e.g. 1234) to quickly unlock the app on this phone next time.</p>
            </div>

            <div>
              <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Vehicle License Plate Number</label>
              <input type="text" id="driver-van-no" required minlength="6" class="cr-input uppercase tracking-wider font-mono font-bold text-center text-base" placeholder="__  __  __  ____" autocomplete="off" autocorrect="off" autocapitalize="characters" spellcheck="false" data-lpignore="true" />
              <p class="text-[10px] text-slate-400 mt-1 text-center font-medium">Spaces fill automatically as you type (State, District, Series, Number)</p>
            </div>

            <div>
              <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Vehicle Type</label>
              <select id="driver-vehicle-type" class="cr-input">
                <option value="4_wheeler">🚌 4-Wheeler Transit Van (Standard)</option>
                <option value="2_wheeler">🛵 2-Wheeler Shuttle</option>
              </select>
            </div>

            <button type="submit" id="driver-submit-btn" class="cr-btn bg-amber-500 hover:bg-amber-400 text-white w-full py-2.5 mt-2 font-bold shadow-md cursor-pointer">
              Register Vehicle & Open Driver Console
            </button>
          </form>
        </div>
      </div>
    `;
  }

  static attachEvents() {
    const existingDeviceUser = localStorage.getItem('campusride_account_created_driver');

    // DEVICE LOCK SCREEN HANDLERS
    if (existingDeviceUser) {
      const signinBtn = document.getElementById('driver-device-signin-btn');
      if (signinBtn) {
        signinBtn.onclick = () => {
          localStorage.setItem('campusride_app_role', 'driver');
          window.location.hash = '#/';
          window.location.reload();
        };
      }

      const deleteBtn = document.getElementById('driver-device-delete-btn');
      if (deleteBtn) {
        deleteBtn.onclick = async () => {
          const ok = await window.crConfirm({
            title: 'Delete Driver Account?',
            message: `Permanently delete driver account "@${existingDeviceUser}" from this device? This action cannot be undone.`,
            confirmText: 'Delete Account',
            tone: 'danger',
            icon: '🗑️',
            badge: 'Account Removal'
          });
          if (!ok) return;
          deleteBtn.disabled = true;
          deleteBtn.textContent = 'Deleting account...';

          try {
            await window.api.request('/api/auth/delete-device-account', {
              method: 'POST',
              body: JSON.stringify({ username: existingDeviceUser, role: 'driver' })
            });

            localStorage.removeItem('campusride_account_created_driver');
            localStorage.removeItem('campusride_saved_account_driver');
            sessionStorage.removeItem('campusride_pin_unlocked_driver');
            localStorage.removeItem('campusride_device_driver_username');
            localStorage.removeItem('campusride_driver_token');
            window.showToast(`Driver account "@${existingDeviceUser}" deleted. You can now register a new driver.`, 'success');

            const appEl = document.getElementById('app');
            appEl.innerHTML = DriverRegisterPage.render();
            DriverRegisterPage.attachEvents();
          } catch (err) {
            window.showToast(err.message, 'error');
            deleteBtn.disabled = false;
            deleteBtn.textContent = `🗑️ Delete @${existingDeviceUser} & Register New Account`;
          }
        };
      }
      return;
    }

    // REGISTRATION FORM HANDLERS
    const togglePassBtn = document.getElementById('toggle-driver-password');
    const passInput = document.getElementById('driver-password');
    if (togglePassBtn && passInput) {
      togglePassBtn.onclick = () => {
        const isPass = passInput.type === 'password';
        passInput.type = isPass ? 'text' : 'password';
        togglePassBtn.textContent = isPass ? '🙈' : '👁️';
      };
    }

    const togglePinBtn = document.getElementById('toggle-driver-pin');
    const pinInput = document.getElementById('driver-pin');
    if (togglePinBtn && pinInput) {
      togglePinBtn.onclick = () => {
        const isPass = pinInput.type === 'password';
        pinInput.type = isPass ? 'text' : 'password';
        togglePinBtn.textContent = isPass ? '🙈' : '👁️';
      };
    }

    // Auto-spacing Indian License Plate Formatter (Supports mobile virtual keyboards)
    const vanNoInput = document.getElementById('driver-van-no');
    if (vanNoInput) {
      let prevVal = '';
      let isBackspacing = false;
      vanNoInput.addEventListener('keydown', (e) => {
        isBackspacing = e.key === 'Backspace' || e.key === 'Delete';
      });

      vanNoInput.addEventListener('input', () => {
        const curVal = vanNoInput.value;
        if (isBackspacing || curVal.length < prevVal.length) {
          prevVal = curVal;
          return;
        }

        let raw = curVal.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
        if (raw.length > 10) raw = raw.slice(0, 10);

        let formatted = '';
        if (raw.length <= 2) {
          formatted = raw;
        } else if (raw.length <= 4) {
          formatted = raw.slice(0, 2) + ' ' + raw.slice(2);
        } else if (raw.length <= 6) {
          formatted = raw.slice(0, 2) + ' ' + raw.slice(2, 4) + ' ' + raw.slice(4);
        } else {
          let state = raw.slice(0, 2);
          let rto = raw.slice(2, 4);
          let tail = raw.slice(4);
          let lettersMatch = tail.match(/^[A-Z]+/);
          if (lettersMatch) {
            let series = lettersMatch[0].slice(0, 2);
            let digits = tail.slice(series.length).slice(0, 4);
            formatted = `${state} ${rto} ${series}${digits ? ' ' + digits : ''}`;
          } else {
            formatted = `${state} ${rto} ${tail.slice(0, 2)} ${tail.slice(2, 6)}`;
          }
        }
        vanNoInput.value = formatted.trim();
        prevVal = vanNoInput.value;
      });
    }

    const form = document.getElementById('driver-reg-form');
    if (form) {
      form.onsubmit = async (e) => {
        e.preventDefault();
        const fullName = document.getElementById('driver-name').value.trim();
        const username = document.getElementById('driver-username').value.trim();
        const phone = document.getElementById('driver-phone').value.trim();
        const password = document.getElementById('driver-password').value;
        const pin = document.getElementById('driver-pin').value.trim();
        const vehicleNo = document.getElementById('driver-van-no').value.trim();
        const vehicleType = document.getElementById('driver-vehicle-type').value;
        const submitBtn = document.getElementById('driver-submit-btn');

        // Full Name Validation (Must contain at least first name and last name)
        const nameParts = fullName.split(/\s+/).filter(Boolean);
        if (nameParts.length < 2 || nameParts[0].length < 2 || nameParts[1].length < 2) {
          return window.showToast('Please enter your full name (both first and last name, e.g. Ramu Chandan)', 'error');
        }

        if (!username || username.length < 3) {
          return window.showToast('Username must be at least 3 characters', 'error');
        }

        if (!pin || !/^\d{4}$/.test(pin)) {
          return window.showToast('Please enter a valid 4-digit numeric Security PIN (e.g. 1234)', 'error');
        }

        submitBtn.disabled = true;
        submitBtn.textContent = 'Registering vehicle...';

        try {
          const res = await window.api.request('/api/auth/register-driver', {
            method: 'POST',
            body: JSON.stringify({ fullName, username, phone, password, pin, vehicleNo, vehicleType })
          });

          // Save 1-account-per-device creation lock
          localStorage.setItem('campusride_account_created_driver', username);
          // Set role and ensure user lands directly on Login page
          localStorage.setItem('campusride_app_role', 'driver');
          localStorage.removeItem('campusride_saved_account_driver');
          localStorage.removeItem('campusride_driver_token');
          sessionStorage.removeItem('campusride_pin_unlocked_driver');
          window.LoginPage.isPasswordMode = true;

          window.showToast('Driver account created successfully! Please sign in with your credentials.', 'success');
          window.location.hash = '#/';
          window.location.reload();
        } catch (err) {
          window.showToast(err.message, 'error');
          submitBtn.disabled = false;
          submitBtn.textContent = 'Register Vehicle & Open Driver Console';
        }
      };
    }
  }
}

window.DriverRegisterPage = DriverRegisterPage;
