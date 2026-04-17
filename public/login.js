document.getElementById("login-form").addEventListener("submit", async (e) => {
  e.preventDefault();

  const payload = {
    host: document.getElementById("host").value,
    port: parseInt(document.getElementById("port").value, 10),
    user: document.getElementById("user").value,
    password: document.getElementById("password").value,
    dbName: document.getElementById("dbName").value,
  };

  const res = await fetch("/api/connect", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  if (res.ok) {
    window.location.href = "/main.html";
  } else {
    const data = await res.json();
    document.getElementById("error").textContent = data.error || "Błąd";
  }
});
