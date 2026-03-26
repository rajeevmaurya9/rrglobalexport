const loginForm = document.getElementById("loginForm");
const loginMessage = document.getElementById("loginMessage");
const loginStatus = document.getElementById("loginStatus");
const dashboardPanel = document.getElementById("dashboardPanel");
const dashboardWelcome = document.getElementById("dashboardWelcome");
const dashboardUserName = document.getElementById("dashboardUserName");
const dashboardUserEmail = document.getElementById("dashboardUserEmail");
const logoutButton = document.getElementById("logoutButton");
const adminLoginCard = document.getElementById("adminLoginCard");
const customerList = document.getElementById("customerList");
const refreshCustomersButton = document.getElementById("refreshCustomersButton");

function setLoggedOutState() {
  localStorage.removeItem("rrGlobalAuthToken");
  localStorage.removeItem("rrGlobalUserName");
  localStorage.removeItem("rrGlobalUserEmail");

  if (loginStatus) {
    loginStatus.textContent = "Logged out";
  }

  if (dashboardPanel) {
    dashboardPanel.hidden = true;
  }

  if (adminLoginCard) {
    adminLoginCard.hidden = false;
  }

  if (loginMessage) {
    loginMessage.textContent = "";
    delete loginMessage.dataset.state;
  }

  if (customerList) {
    customerList.innerHTML = '<tr><td colspan="8" class="customer-list-empty">Login to view customer records.</td></tr>';
  }
}

function setLoggedInState(user) {
  localStorage.setItem("rrGlobalUserName", user.name);
  localStorage.setItem("rrGlobalUserEmail", user.email);

  if (loginStatus) {
    loginStatus.textContent = `Logged in as ${user.name}`;
  }

  if (dashboardPanel) {
    dashboardPanel.hidden = false;
  }

  if (adminLoginCard) {
    adminLoginCard.hidden = true;
  }

  if (dashboardWelcome) {
    dashboardWelcome.textContent = `Welcome back, ${user.name}`;
  }

  if (dashboardUserName) {
    dashboardUserName.textContent = user.name;
  }

  if (dashboardUserEmail) {
    dashboardUserEmail.textContent = user.email;
  }

  loadCustomers();
}

function renderCustomers(customers) {
  if (!customerList) {
    return;
  }

  if (!customers.length) {
    customerList.innerHTML = '<tr><td colspan="8" class="customer-list-empty">No customer records yet.</td></tr>';
    return;
  }

  customerList.innerHTML = customers
    .map((customer) => {
      const createdAt = new Date(customer.createdAt).toLocaleString();

      return `
        <tr>
          <td>${customer.name || "-"}</td>
          <td>${customer.email || "-"}</td>
          <td>${customer.phone || "-"}</td>
          <td>${customer.company || "-"}</td>
          <td>${customer.country || "-"}</td>
          <td>${customer.productInterest || "-"}</td>
          <td>${customer.message || "-"}</td>
          <td>${createdAt}</td>
        </tr>
      `;
    })
    .join("");
}

async function loadCustomers() {
  const token = localStorage.getItem("rrGlobalAuthToken");

  if (!token || !customerList) {
    return;
  }

  customerList.innerHTML = '<tr><td colspan="8" class="customer-list-empty">Loading customer records...</td></tr>';

  try {
    const response = await fetch("/api/admin/customers", {
      headers: {
        Authorization: `Bearer ${token}`
      }
    });

    if (!response.ok) {
      let message = "Unable to load customer records.";
      try {
        const errorResult = await response.json();
        if (errorResult.message) {
          message = errorResult.message;
        }
      } catch (error) {
      }

      customerList.innerHTML = `<tr><td colspan="8" class="customer-list-empty">${message}</td></tr>`;
      return;
    }

    const result = await response.json();
    renderCustomers(result.customers || []);
  } catch (error) {
    customerList.innerHTML = '<tr><td colspan="8" class="customer-list-empty">Unable to load customer records.</td></tr>';
  }
}

async function submitLogin(event) {
  event.preventDefault();
  loginMessage.textContent = "Checking your login details...";

  const formData = new FormData(loginForm);
  const payload = {
    email: String(formData.get("email") || "").trim(),
    password: String(formData.get("password") || "")
  };

  try {
    const response = await fetch("/api/login", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload)
    });

    const result = await response.json();

    if (!response.ok) {
      loginMessage.textContent = result.message || "Login failed. Please try again.";
      loginMessage.dataset.state = "error";
      return;
    }

    localStorage.setItem("rrGlobalAuthToken", result.token);
    loginMessage.textContent = `Welcome back, ${result.user.name}.`;
    loginMessage.dataset.state = "success";
    setLoggedInState(result.user);
    loginForm.reset();
  } catch (error) {
    loginMessage.textContent = "Server se connection nahi ho paaya. Please backend start karo.";
    loginMessage.dataset.state = "error";
  }
}

async function hydrateLoginState() {
  const token = localStorage.getItem("rrGlobalAuthToken");
  const cachedName = localStorage.getItem("rrGlobalUserName");
  const cachedEmail = localStorage.getItem("rrGlobalUserEmail");

  if (!token) {
    setLoggedOutState();
    return;
  }

  if (cachedName && cachedEmail) {
    setLoggedInState({
      name: cachedName,
      email: cachedEmail
    });
  }

  try {
    const response = await fetch("/api/me", {
      headers: {
        Authorization: `Bearer ${token}`
      }
    });

    if (!response.ok) {
      setLoggedOutState();
      return;
    }

    const result = await response.json();
    setLoggedInState(result.user);
  } catch (error) {
    if (!(cachedName && cachedEmail)) {
      setLoggedOutState();
    }
  }
}

async function handleLogout() {
  const token = localStorage.getItem("rrGlobalAuthToken");

  try {
    if (token) {
      await fetch("/api/logout", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`
        }
      });
    }
  } catch (error) {
  }

  setLoggedOutState();
}

loginForm.addEventListener("submit", submitLogin);
logoutButton.addEventListener("click", handleLogout);
if (refreshCustomersButton) {
  refreshCustomersButton.addEventListener("click", loadCustomers);
}
hydrateLoginState();
