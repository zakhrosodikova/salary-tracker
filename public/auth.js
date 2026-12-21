'use strict';

const form = document.getElementById('auth-form');
const errorElement = document.getElementById('form-error');
const submitButton = document.getElementById('submit-button');
const isRegister = form.dataset.mode === 'register';

function showFormError(message) {
  errorElement.textContent = message;
  errorElement.hidden = false;
}

async function handleSubmit(event) {
  event.preventDefault();
  errorElement.hidden = true;

  const email = form.elements.email.value.trim();
  const password = form.elements.password.value;

  if (!email || !password) {
    showFormError('Заполните email и пароль.');
    return;
  }

  if (isRegister) {
    if (password.length < 8) {
      showFormError('Пароль должен быть не короче 8 символов.');
      return;
    }
    if (password !== form.elements.passwordConfirm.value) {
      showFormError('Пароли не совпадают.');
      return;
    }
  }

  submitButton.disabled = true;

  try {
    const response = await fetch(isRegister ? '/api/auth/register' : '/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });

    if (!response.ok) {
      const data = await response.json().catch(() => null);
      throw new Error(data?.error ?? `Ошибка сервера (${response.status})`);
    }

    location.replace('index.html');
  } catch (error) {
    showFormError(error.message);
    submitButton.disabled = false;
  }
}

// Already logged in: no need to see this page
fetch('/api/auth/me')
  .then((response) => {
    if (response.ok) {
      location.replace('index.html');
    }
  })
  .catch(() => {});

form.addEventListener('submit', handleSubmit);
