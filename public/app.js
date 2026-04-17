const state = {
  tableNames: [],
  columnNames: [],
  tableContent: [],
  activeTable: "",
  primaryKeyColumn: "",
  foreignKeys: {},
  foreignKeyValues: {},
  displayColumns: [],
  selectedRecord: null,
  searchQuery: "",
};

const els = {
  tablesList: document.getElementById("tables-list"),
  tableTitle: document.getElementById("table-title"),
  recordCount: document.getElementById("record-count"),
  status: document.getElementById("status"),
  error: document.getElementById("error"),
  dataTable: document.getElementById("data-table"),
  emptyState: document.getElementById("empty-state"),
  search: document.getElementById("search"),
  refresh: document.getElementById("refresh"),
  addRecord: document.getElementById("add-record"),
  updateRecord: document.getElementById("update-record"),
  deleteRecord: document.getElementById("delete-record"),
  logout: document.getElementById("logout"),
  modalRoot: document.getElementById("modal-root"),
  notificationRoot: document.getElementById("notification-root"),
  createTable: document.getElementById("create-table"),
  updateTable: document.getElementById("update-table"),
  deleteTable: document.getElementById("delete-table"),
};

async function api(url, payload) {
  const res = await fetch(url, payload);
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) {
      window.location.href = "/login.html";
    }
    throw new Error(data.error || "Błąd");
  }
  return res.json();
}

function showNotification(message, type = "success") {
  const note = document.createElement("div");
  note.className = `notification ${type} show`;
  note.innerHTML = `
    <div class="notification-content">${message}</div>
    <div class="notification-progress"></div>
    <button class="notification-close-btn">&times;</button>
  `;
  const btn = note.querySelector(".notification-close-btn");
  btn.addEventListener("click", () => note.remove());
  els.notificationRoot.appendChild(note);
  setTimeout(() => note.remove(), 4000);
}

function setStatus(text = "") {
  els.status.textContent = text;
}

function setError(text = "") {
  if (!text) {
    els.error.style.display = "none";
    els.error.textContent = "";
  } else {
    els.error.style.display = "block";
    els.error.textContent = text;
  }
}

async function fetchTableNames() {
  setStatus("Pobieranie listy tabel...");
  setError("");
  const names = await api("/api/tables");
  state.tableNames = names;
  renderTablesList();
  setStatus("");

  if (names.length > 0 && !state.activeTable) {
    await handleTableSelect(names[0]);
  }
  if (names.length === 0) {
    setStatus("Baza danych nie zawiera tabel.");
  }
}

async function handleTableSelect(tableName) {
  setError("");
  state.activeTable = tableName;
  state.selectedRecord = null;
  setStatus(`Ładowanie danych tabeli ${tableName}...`);

  const schemaInfo = await api("/api/table-columns", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tableName }),
  });

  state.columnNames = schemaInfo.columns;
  state.foreignKeys = schemaInfo.foreignKeys;
  state.primaryKeyColumn = schemaInfo.columns[0] || "";

  const content = await api("/api/table-content", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tableName }),
  });

  state.tableContent = content;
  state.displayColumns = buildDisplayColumns(content, schemaInfo);
  setStatus("");
  renderTable();
}

function buildDisplayColumns(content, schemaInfo) {
  const fkColumns = Object.keys(schemaInfo.foreignKeys);
  const baseColumns = schemaInfo.columns.filter((c) => !fkColumns.includes(c));

  const fkDisplayColumns = Object.values(schemaInfo.foreignKeys).flatMap((fk) =>
    fk.descriptive_columns.map((col) => `${fk.column_name}__${col}`),
  );

  const displayFromData =
    content.length > 0
      ? Object.keys(content[0]).filter((key) => key.includes("__"))
      : [];

  return [...baseColumns, ...fkDisplayColumns, ...displayFromData].filter(
    (col, idx, arr) => arr.indexOf(col) === idx,
  );
}

function renderTablesList() {
  els.tablesList.innerHTML = "";
  state.tableNames.forEach((name) => {
    const li = document.createElement("li");
    li.className = state.activeTable === name ? "active-table" : "";
    const a = document.createElement("a");
    a.href = "#";
    a.textContent = name;
    a.addEventListener("click", (e) => {
      e.preventDefault();
      handleTableSelect(name);
    });
    li.appendChild(a);
    els.tablesList.appendChild(li);
  });
}

function renderTable() {
  els.tableTitle.textContent = state.activeTable
    ? `Tabela: ${state.activeTable}`
    : "Wybierz tabelę z listy";

  els.recordCount.textContent =
    state.activeTable && !els.error.textContent
      ? `Liczba rekordów: ${state.tableContent.length}`
      : "";

  const filtered = filterRows();

  els.dataTable.innerHTML = "";
  els.emptyState.textContent = "";

  if (!state.activeTable) {
    els.emptyState.textContent =
      "Wybierz tabelę z panelu bocznego, aby wyświetlić jej zawartość.";
    return;
  }

  if (filtered.length === 0) {
    els.emptyState.textContent = "Tabela jest pusta.";
    return;
  }

  const thead = document.createElement("thead");
  const headRow = document.createElement("tr");
  const selectTh = document.createElement("th");
  selectTh.textContent = "Zaznacz";
  headRow.appendChild(selectTh);

  state.displayColumns.forEach((col) => {
    const th = document.createElement("th");
    th.textContent = col.replace(/__/g, " → ");
    headRow.appendChild(th);
  });

  thead.appendChild(headRow);
  els.dataTable.appendChild(thead);

  const tbody = document.createElement("tbody");

  filtered.forEach((row, idx) => {
    const tr = document.createElement("tr");
    const isSelected =
      state.selectedRecord &&
      state.selectedRecord[state.primaryKeyColumn] ===
        row[state.primaryKeyColumn];
    if (isSelected) tr.className = "selected-row";

    const tdSelect = document.createElement("td");
    const radio = document.createElement("input");
    radio.type = "radio";
    radio.name = "record-select";
    radio.checked = isSelected;
    radio.addEventListener("change", () => {
      state.selectedRecord = row;
      renderTable();
    });
    tdSelect.appendChild(radio);
    tr.appendChild(tdSelect);

    state.displayColumns.forEach((col) => {
      const td = document.createElement("td");
      const val = row[col];
      td.innerHTML =
        val === null || val === undefined ? "<em>NULL</em>" : String(val);
      tr.appendChild(td);
    });

    tbody.appendChild(tr);
  });

  els.dataTable.appendChild(tbody);
}

function filterRows() {
  const needle = state.searchQuery.toLowerCase().trim();
  if (!needle) return state.tableContent;

  return state.tableContent.filter((row) =>
    state.displayColumns.some((col) => {
      const value = row[col];
      return value !== null && value !== undefined
        ? String(value).toLowerCase().includes(needle)
        : false;
    }),
  );
}

async function fetchForeignKeyValues() {
  const newFkValues = {};
  for (const colName in state.foreignKeys) {
    try {
      const values = await api("/api/foreign-key-values", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fkInfo: state.foreignKeys[colName] }),
      });
      newFkValues[colName] = values;
    } catch {
      showNotification(
        `Nie udało się pobrać opcji dla pola ${colName}.`,
        "error",
      );
    }
  }
  state.foreignKeyValues = newFkValues;
}

function openModal(content) {
  els.modalRoot.innerHTML = "";
  els.modalRoot.appendChild(content);
}

function closeModal() {
  els.modalRoot.innerHTML = "";
}

function createModal(title, formContent, onSubmit) {
  const overlay = document.createElement("div");
  overlay.className = "popup-overlay";

  const modal = document.createElement("div");
  modal.className = "popup-modal";

  const h2 = document.createElement("h2");
  h2.textContent = title;

  const form = document.createElement("form");
  form.appendChild(formContent);

  const actions = document.createElement("div");
  actions.className = "popup-actions";

  const submitBtn = document.createElement("button");
  submitBtn.type = "submit";
  submitBtn.className = "btn-primary";
  submitBtn.textContent = "Zapisz";

  const cancelBtn = document.createElement("button");
  cancelBtn.type = "button";
  cancelBtn.className = "btn-secondary";
  cancelBtn.textContent = "Anuluj";
  cancelBtn.addEventListener("click", closeModal);

  actions.appendChild(submitBtn);
  actions.appendChild(cancelBtn);

  form.appendChild(actions);
  form.addEventListener("submit", onSubmit);

  modal.appendChild(h2);
  modal.appendChild(form);
  overlay.appendChild(modal);

  return overlay;
}

function createFormFields(record = {}) {
  const fragment = document.createDocumentFragment();

  state.columnNames
    .filter((col) => col !== state.primaryKeyColumn)
    .forEach((col) => {
      const wrapper = document.createElement("div");
      wrapper.className = "form-group";

      const label = document.createElement("label");
      label.textContent = `${col}:`;
      label.htmlFor = col;

      let input;
      if (state.foreignKeys[col]) {
        input = document.createElement("select");
        input.className = "form-input";
        input.id = col;
        input.name = col;

        const emptyOpt = document.createElement("option");
        emptyOpt.value = "";
        emptyOpt.textContent = "-- Wybierz --";
        input.appendChild(emptyOpt);

        (state.foreignKeyValues[col] || []).forEach((opt) => {
          const o = document.createElement("option");
          o.value = opt.id;
          o.textContent = opt.display;
          if (String(opt.id) === String(record[col])) o.selected = true;
          input.appendChild(o);
        });
      } else {
        input = document.createElement("input");
        input.type = "text";
        input.className = "form-input";
        input.id = col;
        input.name = col;
        input.value = record[col] ?? "";
      }

      wrapper.appendChild(label);
      wrapper.appendChild(input);
      fragment.appendChild(wrapper);
    });

  return fragment;
}

async function openAddModal() {
  if (!state.activeTable) return;
  await fetchForeignKeyValues();
  const formFields = createFormFields();
  const modal = createModal(
    `Dodaj rekord do tabeli ${state.activeTable}`,
    formFields,
    async (e) => {
      e.preventDefault();
      const formData = new FormData(e.currentTarget);
      const record = {};
      for (const [key, value] of formData.entries()) {
        record[key] = value === "" ? null : value;
      }
      try {
        await api("/api/insert", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ tableName: state.activeTable, record }),
        });
        showNotification("Rekord dodany pomyślnie!", "success");
        closeModal();
        handleTableSelect(state.activeTable);
      } catch (err) {
        showNotification(String(err.message || err), "error");
      }
    },
  );
  openModal(modal);
}

async function openUpdateModal() {
  if (!state.selectedRecord) return;
  await fetchForeignKeyValues();

  const formFields = document.createDocumentFragment();

  const pkWrapper = document.createElement("div");
  pkWrapper.className = "form-group";
  const pkLabel = document.createElement("label");
  pkLabel.textContent = `${state.primaryKeyColumn} (ID):`;
  const pkInput = document.createElement("input");
  pkInput.type = "text";
  pkInput.readOnly = true;
  pkInput.className = "form-input";
  pkInput.value = state.selectedRecord[state.primaryKeyColumn];
  pkWrapper.appendChild(pkLabel);
  pkWrapper.appendChild(pkInput);
  formFields.appendChild(pkWrapper);

  formFields.appendChild(createFormFields(state.selectedRecord));

  const modal = createModal(
    `Aktualizuj rekord w tabeli ${state.activeTable}`,
    formFields,
    async (e) => {
      e.preventDefault();
      const formData = new FormData(e.currentTarget);
      const updatedRecord = {};
      for (const [key, value] of formData.entries()) {
        updatedRecord[key] = value === "" ? null : value;
      }
      try {
        await api("/api/update", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            tableName: state.activeTable,
            recordId: String(state.selectedRecord[state.primaryKeyColumn]),
            primaryKeyColumn: state.primaryKeyColumn,
            updatedRecord,
          }),
        });
        showNotification("Rekord zaktualizowany pomyślnie!", "success");
        closeModal();
        handleTableSelect(state.activeTable);
      } catch (err) {
        showNotification(String(err.message || err), "error");
      }
    },
  );
  openModal(modal);
}

function openDeleteModal() {
  if (!state.selectedRecord) return;

  const overlay = document.createElement("div");
  overlay.className = "popup-overlay";

  const modal = document.createElement("div");
  modal.className = "popup-modal";

  const h2 = document.createElement("h2");
  h2.textContent = `Usuń rekord z tabeli ${state.activeTable}`;

  const p = document.createElement("p");
  p.textContent = `Czy na pewno chcesz usunąć rekord o ID: ${state.selectedRecord[state.primaryKeyColumn]}?`;

  const actions = document.createElement("div");
  actions.className = "popup-actions";

  const delBtn = document.createElement("button");
  delBtn.className = "btn-danger";
  delBtn.textContent = "Usuń rekord";
  delBtn.addEventListener("click", async () => {
    try {
      await api("/api/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tableName: state.activeTable,
          recordId: String(state.selectedRecord[state.primaryKeyColumn]),
          primaryKeyColumn: state.primaryKeyColumn,
        }),
      });
      showNotification("Rekord usunięty pomyślnie!", "success");
      closeModal();
      handleTableSelect(state.activeTable);
    } catch (err) {
      showNotification(String(err.message || err), "error");
    }
  });

  const cancelBtn = document.createElement("button");
  cancelBtn.className = "btn-secondary";
  cancelBtn.textContent = "Anuluj";
  cancelBtn.addEventListener("click", closeModal);

  actions.appendChild(delBtn);
  actions.appendChild(cancelBtn);

  modal.appendChild(h2);
  modal.appendChild(p);
  modal.appendChild(actions);
  overlay.appendChild(modal);
  openModal(overlay);
}

function openCreateTableModal() {
  const overlay = document.createElement("div");
  overlay.className = "popup-overlay";

  const modal = document.createElement("div");
  modal.className = "popup-modal";

  const h2 = document.createElement("h2");
  h2.textContent = "Utwórz nową tabelę";

  const form = document.createElement("form");

  const nameWrapper = document.createElement("div");
  nameWrapper.className = "form-group";
  const nameLabel = document.createElement("label");
  nameLabel.textContent = "Nazwa tabeli:";
  const nameInput = document.createElement("input");
  nameInput.type = "text";
  nameInput.className = "form-input";
  nameInput.name = "newTableName";
  nameWrapper.appendChild(nameLabel);
  nameWrapper.appendChild(nameInput);
  form.appendChild(nameWrapper);

  const pkWrapper = document.createElement("div");
  pkWrapper.className = "form-group";
  const pkLabel = document.createElement("label");
  pkLabel.textContent = "Nazwa klucza głównego (PRIMARY KEY):";
  const pkInput = document.createElement("input");
  pkInput.type = "text";
  pkInput.className = "form-input";
  pkInput.value = "id";
  pkInput.placeholder = "np. id, index, uuid";
  pkWrapper.appendChild(pkLabel);
  pkWrapper.appendChild(pkInput);
  form.appendChild(pkWrapper);

  const columnsLabel = document.createElement("p");
  columnsLabel.textContent = "Kolumny:";
  columnsLabel.style.fontWeight = "bold";
  columnsLabel.style.marginTop = "12px";
  form.appendChild(columnsLabel);

  const columnsContainer = document.createElement("div");
  form.appendChild(columnsContainer);

  function addColumnRow(
    name = "",
    type = "VARCHAR(255)",
    fkTable = "",
    fkColumn = "",
  ) {
    const row = document.createElement("div");
    row.className = "form-group";
    row.style.cssText =
      "display:flex; gap:8px; align-items:center; flex-wrap:wrap; border:1px solid #ddd; padding:8px; border-radius:6px; margin-bottom:6px;";

    const colNameInput = document.createElement("input");
    colNameInput.type = "text";
    colNameInput.className = "form-input";
    colNameInput.placeholder = "Nazwa kolumny";
    colNameInput.value = name;
    colNameInput.dataset.role = "col-name";
    colNameInput.style.flex = "1";

    const colTypeSelect = document.createElement("select");
    colTypeSelect.className = "form-input";
    colTypeSelect.dataset.role = "col-type";
    colTypeSelect.style.flex = "1";
    [
      "VARCHAR(255)",
      "INT",
      "BIGINT",
      "TEXT",
      "BOOLEAN",
      "DATE",
      "DATETIME",
      "FLOAT",
      "DECIMAL(10,2)",
    ].forEach((t) => {
      const opt = document.createElement("option");
      opt.value = t;
      opt.textContent = t;
      if (t === type) opt.selected = true;
      colTypeSelect.appendChild(opt);
    });

    const fkToggle = document.createElement("button");
    fkToggle.type = "button";
    fkToggle.className = "btn-secondary";
    fkToggle.textContent = "🔗 FK";
    fkToggle.style.padding = "4px 10px";
    fkToggle.title = "Dodaj klucz obcy";

    const fkSection = document.createElement("div");
    fkSection.style.cssText =
      "display:none; width:100%; display:none; gap:8px; margin-top:6px; align-items:center; flex-wrap:wrap;";
    fkSection.dataset.role = "fk-section";

    const fkLabel = document.createElement("span");
    fkLabel.textContent = "FK →";
    fkLabel.style.fontWeight = "bold";

    const fkTableSelect = document.createElement("select");
    fkTableSelect.className = "form-input";
    fkTableSelect.dataset.role = "fk-table";
    fkTableSelect.style.flex = "1";

    const emptyOpt = document.createElement("option");
    emptyOpt.value = "";
    emptyOpt.textContent = "-- Tabela --";
    fkTableSelect.appendChild(emptyOpt);

    state.tableNames.forEach((t) => {
      const opt = document.createElement("option");
      opt.value = t;
      opt.textContent = t;
      if (t === fkTable) opt.selected = true;
      fkTableSelect.appendChild(opt);
    });

    const fkColumnInput = document.createElement("input");
    fkColumnInput.type = "text";
    fkColumnInput.className = "form-input";
    fkColumnInput.placeholder = "Kolumna (np. id)";
    fkColumnInput.dataset.role = "fk-column";
    fkColumnInput.value = fkColumn || "id";
    fkColumnInput.style.flex = "1";

    fkTableSelect.addEventListener("change", async () => {
      const selectedTable = fkTableSelect.value;
      if (!selectedTable) return;
      try {
        const schemaInfo = await api("/api/table-columns", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ tableName: selectedTable }),
        });
        fkColumnInput.value = schemaInfo.columns[0] || "id";
      } catch {}
    });

    fkSection.appendChild(fkLabel);
    fkSection.appendChild(fkTableSelect);
    fkSection.appendChild(fkColumnInput);

    let fkVisible = !!fkTable;
    fkSection.style.display = fkVisible ? "flex" : "none";
    fkToggle.style.background = fkVisible ? "#4a90e2" : "";
    fkToggle.style.color = fkVisible ? "#fff" : "";

    fkToggle.addEventListener("click", () => {
      fkVisible = !fkVisible;
      fkSection.style.display = fkVisible ? "flex" : "none";
      fkToggle.style.background = fkVisible ? "#4a90e2" : "";
      fkToggle.style.color = fkVisible ? "#fff" : "";
    });

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "btn-danger";
    removeBtn.textContent = "✕";
    removeBtn.style.padding = "4px 10px";
    removeBtn.addEventListener("click", () => row.remove());

    const topRow = document.createElement("div");
    topRow.style.cssText =
      "display:flex; gap:8px; align-items:center; width:100%;";
    topRow.appendChild(colNameInput);
    topRow.appendChild(colTypeSelect);
    topRow.appendChild(fkToggle);
    topRow.appendChild(removeBtn);

    row.appendChild(topRow);
    row.appendChild(fkSection);
    columnsContainer.appendChild(row);
  }

  addColumnRow();

  const addColBtn = document.createElement("button");
  addColBtn.type = "button";
  addColBtn.className = "btn-secondary";
  addColBtn.textContent = "+ Dodaj kolumnę";
  addColBtn.style.marginTop = "8px";
  addColBtn.addEventListener("click", () => addColumnRow());
  form.appendChild(addColBtn);

  const actions = document.createElement("div");
  actions.className = "popup-actions";

  const submitBtn = document.createElement("button");
  submitBtn.type = "submit";
  submitBtn.className = "btn-primary";
  submitBtn.textContent = "Utwórz";

  const cancelBtn = document.createElement("button");
  cancelBtn.type = "button";
  cancelBtn.className = "btn-secondary";
  cancelBtn.textContent = "Anuluj";
  cancelBtn.addEventListener("click", closeModal);

  actions.appendChild(submitBtn);
  actions.appendChild(cancelBtn);
  form.appendChild(actions);

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const tableName = nameInput.value.trim();
    if (!tableName) {
      showNotification("Nazwa tabeli nie może być pusta.", "error");
      return;
    }

    const pkName = pkInput.value.trim() || "id";
    const rows = columnsContainer.querySelectorAll(".form-group");
    const columns = [];
    const foreignKeys = [];

    for (const row of rows) {
      const colName = row.querySelector("[data-role='col-name']").value.trim();
      const colType = row.querySelector("[data-role='col-type']").value;
      const fkTable = row.querySelector("[data-role='fk-table']").value;
      const fkColumn = row
        .querySelector("[data-role='fk-column']")
        .value.trim();

      if (!colName) continue;
      columns.push({ name: colName, type: colType });

      if (fkTable && fkColumn) {
        foreignKeys.push({
          column: colName,
          referencedTable: fkTable,
          referencedColumn: fkColumn,
        });
      }
    }

    try {
      await api("/api/create-table", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tableName, pkName, columns, foreignKeys }),
      });
      showNotification(`Tabela ${tableName} utworzona pomyślnie!`, "success");
      closeModal();
      fetchTableNames();
    } catch (err) {
      showNotification(String(err.message || err), "error");
    }
  });

  modal.appendChild(h2);
  modal.appendChild(form);
  overlay.appendChild(modal);
  openModal(overlay);
}

async function openUpdateTableModal() {
  if (!state.activeTable) return;

  const overlay = document.createElement("div");
  overlay.className = "popup-overlay";

  const modal = document.createElement("div");
  modal.className = "popup-modal";

  const h2 = document.createElement("h2");
  h2.textContent = `Edytuj tabelę ${state.activeTable}`;

  const form = document.createElement("form");

  const nameWrapper = document.createElement("div");
  nameWrapper.className = "form-group";
  const nameLabel = document.createElement("label");
  nameLabel.textContent = "Nazwa tabeli:";
  const nameInput = document.createElement("input");
  nameInput.type = "text";
  nameInput.className = "form-input";
  nameInput.value = state.activeTable;
  nameWrapper.appendChild(nameLabel);
  nameWrapper.appendChild(nameInput);
  form.appendChild(nameWrapper);

  let currentColumns = [];
  let currentForeignKeys = {};
  try {
    const schemaInfo = await api("/api/table-columns", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tableName: state.activeTable }),
    });
    currentColumns = schemaInfo.columns;
    currentForeignKeys = schemaInfo.foreignKeys;
  } catch (err) {
    showNotification("Nie udało się pobrać kolumn tabeli.", "error");
    return;
  }

  const existingLabel = document.createElement("p");
  existingLabel.textContent = "Istniejące kolumny:";
  existingLabel.style.fontWeight = "bold";
  existingLabel.style.marginTop = "12px";
  form.appendChild(existingLabel);

  const existingContainer = document.createElement("div");
  form.appendChild(existingContainer);

  const toDelete = new Set();

  currentColumns.forEach((colName) => {
    const row = document.createElement("div");
    row.className = "form-group";
    row.style.cssText =
      "display:flex; gap:8px; align-items:center; padding:6px; border:1px solid #ddd; border-radius:6px; margin-bottom:4px;";

    const colLabel = document.createElement("span");
    colLabel.style.flex = "1";

    const fkInfo = currentForeignKeys[colName];
    if (fkInfo) {
      colLabel.textContent = `${colName} → ${fkInfo.referenced_table}.${fkInfo.referenced_column}`;
      colLabel.style.color = "#4a90e2";
      colLabel.title = "Klucz obcy";
    } else {
      colLabel.textContent = colName;
    }

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "btn-danger";
    deleteBtn.textContent = "✕ Usuń";
    deleteBtn.style.padding = "4px 10px";
    deleteBtn.addEventListener("click", () => {
      if (colName.toLowerCase() === currentColumns[0]) {
        showNotification("Nie można usunąć klucza głównego.", "error");
        return;
      }
      if (toDelete.has(colName)) {
        toDelete.delete(colName);
        row.style.opacity = "1";
        deleteBtn.textContent = "✕ Usuń";
      } else {
        toDelete.add(colName);
        row.style.opacity = "0.4";
        deleteBtn.textContent = "↩ Cofnij";
      }
    });

    row.appendChild(colLabel);
    row.appendChild(deleteBtn);
    existingContainer.appendChild(row);
  });

  const newLabel = document.createElement("p");
  newLabel.textContent = "Dodaj nowe kolumny:";
  newLabel.style.fontWeight = "bold";
  newLabel.style.marginTop = "12px";
  form.appendChild(newLabel);

  const newColumnsContainer = document.createElement("div");
  form.appendChild(newColumnsContainer);

  function addNewColumnRow() {
    const row = document.createElement("div");
    row.className = "form-group";
    row.style.cssText =
      "display:flex; gap:8px; align-items:center; flex-wrap:wrap; border:1px solid #ddd; padding:8px; border-radius:6px; margin-bottom:6px;";

    const colNameInput = document.createElement("input");
    colNameInput.type = "text";
    colNameInput.className = "form-input";
    colNameInput.placeholder = "Nazwa kolumny";
    colNameInput.dataset.role = "col-name";
    colNameInput.style.flex = "1";

    const colTypeSelect = document.createElement("select");
    colTypeSelect.className = "form-input";
    colTypeSelect.dataset.role = "col-type";
    colTypeSelect.style.flex = "1";
    [
      "VARCHAR(255)",
      "INT",
      "BIGINT",
      "TEXT",
      "BOOLEAN",
      "DATE",
      "DATETIME",
      "FLOAT",
      "DECIMAL(10,2)",
    ].forEach((t) => {
      const opt = document.createElement("option");
      opt.value = t;
      opt.textContent = t;
      colTypeSelect.appendChild(opt);
    });

    const fkToggle = document.createElement("button");
    fkToggle.type = "button";
    fkToggle.className = "btn-secondary";
    fkToggle.textContent = "🔗 FK";
    fkToggle.style.padding = "4px 10px";
    fkToggle.title = "Dodaj klucz obcy";

    const fkSection = document.createElement("div");
    fkSection.style.cssText =
      "display:none; gap:8px; margin-top:6px; align-items:center; flex-wrap:wrap; width:100%;";
    fkSection.dataset.role = "fk-section";

    const fkLabel = document.createElement("span");
    fkLabel.textContent = "FK →";
    fkLabel.style.fontWeight = "bold";

    const fkTableSelect = document.createElement("select");
    fkTableSelect.className = "form-input";
    fkTableSelect.dataset.role = "fk-table";
    fkTableSelect.style.flex = "1";

    const emptyOpt = document.createElement("option");
    emptyOpt.value = "";
    emptyOpt.textContent = "-- Tabela --";
    fkTableSelect.appendChild(emptyOpt);

    state.tableNames.forEach((t) => {
      const opt = document.createElement("option");
      opt.value = t;
      opt.textContent = t;
      fkTableSelect.appendChild(opt);
    });

    const fkColumnInput = document.createElement("input");
    fkColumnInput.type = "text";
    fkColumnInput.className = "form-input";
    fkColumnInput.placeholder = "Kolumna (np. id)";
    fkColumnInput.dataset.role = "fk-column";
    fkColumnInput.value = "id";
    fkColumnInput.style.flex = "1";

    fkTableSelect.addEventListener("change", async () => {
      const selectedTable = fkTableSelect.value;
      if (!selectedTable) return;
      try {
        const schemaInfo = await api("/api/table-columns", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ tableName: selectedTable }),
        });
        fkColumnInput.value = schemaInfo.columns[0] || "id";
      } catch {}
    });

    fkSection.appendChild(fkLabel);
    fkSection.appendChild(fkTableSelect);
    fkSection.appendChild(fkColumnInput);

    let fkVisible = false;
    fkToggle.addEventListener("click", () => {
      fkVisible = !fkVisible;
      fkSection.style.display = fkVisible ? "flex" : "none";
      fkToggle.style.background = fkVisible ? "#4a90e2" : "";
      fkToggle.style.color = fkVisible ? "#fff" : "";
    });

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "btn-danger";
    removeBtn.textContent = "✕";
    removeBtn.style.padding = "4px 10px";
    removeBtn.addEventListener("click", () => row.remove());

    const topRow = document.createElement("div");
    topRow.style.cssText =
      "display:flex; gap:8px; align-items:center; width:100%;";
    topRow.appendChild(colNameInput);
    topRow.appendChild(colTypeSelect);
    topRow.appendChild(fkToggle);
    topRow.appendChild(removeBtn);

    row.appendChild(topRow);
    row.appendChild(fkSection);
    newColumnsContainer.appendChild(row);
  }

  const addColBtn = document.createElement("button");
  addColBtn.type = "button";
  addColBtn.className = "btn-secondary";
  addColBtn.textContent = "+ Dodaj kolumnę";
  addColBtn.style.marginTop = "8px";
  addColBtn.addEventListener("click", addNewColumnRow);
  form.appendChild(addColBtn);

  const actions = document.createElement("div");
  actions.className = "popup-actions";

  const submitBtn = document.createElement("button");
  submitBtn.type = "submit";
  submitBtn.className = "btn-primary";
  submitBtn.textContent = "Zapisz zmiany";

  const cancelBtn = document.createElement("button");
  cancelBtn.type = "button";
  cancelBtn.className = "btn-secondary";
  cancelBtn.textContent = "Anuluj";
  cancelBtn.addEventListener("click", closeModal);

  actions.appendChild(submitBtn);
  actions.appendChild(cancelBtn);
  form.appendChild(actions);

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const newTableName = nameInput.value.trim();
    if (!newTableName) {
      showNotification("Nazwa tabeli nie może być pusta.", "error");
      return;
    }

    const columns = [];

    toDelete.forEach((colName) => {
      columns.push({ action: "delete", name: colName });
    });

    const newRows = newColumnsContainer.querySelectorAll(".form-group");
    for (const row of newRows) {
      const colName = row.querySelector("[data-role='col-name']").value.trim();
      const colType = row.querySelector("[data-role='col-type']").value;
      const fkTable = row.querySelector("[data-role='fk-table']").value;
      const fkColumn = row
        .querySelector("[data-role='fk-column']")
        .value.trim();

      if (!colName) continue;

      columns.push({ action: "add", name: colName, type: colType });

      if (fkTable && fkColumn) {
        columns.push({
          action: "add-fk",
          column: colName,
          referencedTable: fkTable,
          referencedColumn: fkColumn,
        });
      }
    }

    try {
      await api("/api/update-table", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tableName: state.activeTable,
          newTableName,
          columns,
        }),
      });
      showNotification("Tabela zaktualizowana pomyślnie!", "success");
      closeModal();
      state.activeTable = newTableName;
      fetchTableNames();
    } catch (err) {
      showNotification(String(err.message || err), "error");
    }
  });

  modal.appendChild(h2);
  modal.appendChild(form);
  overlay.appendChild(modal);
  openModal(overlay);
}

function openDeleteTableModal() {
  const overlay = document.createElement("div");
  overlay.className = "popup-overlay";

  const modal = document.createElement("div");
  modal.className = "popup-modal";

  const h2 = document.createElement("h2");
  h2.textContent = `Usuń tabelę ${state.activeTable}`;

  const p = document.createElement("p");
  p.textContent = `Czy na pewno chcesz usunąć tabelę ${state.activeTable} wraz z całą jej zawartością?`;

  const actions = document.createElement("div");
  actions.className = "popup-actions";

  const delBtn = document.createElement("button");
  delBtn.className = "btn-danger";
  delBtn.textContent = "Usuń tabelę";
  delBtn.addEventListener("click", async () => {
    try {
      await api("/api/delete-table", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tableName: state.activeTable }),
      });
      showNotification(
        `Tabela ${state.activeTable} usunięta pomyślnie!`,
        "success",
      );
      closeModal();
      fetchTableNames();
    } catch (err) {
      showNotification(String(err.message || err), "error");
    }
  });

  const cancelBtn = document.createElement("button");
  cancelBtn.className = "btn-secondary";
  cancelBtn.textContent = "Anuluj";
  cancelBtn.addEventListener("click", closeModal);

  actions.appendChild(delBtn);
  actions.appendChild(cancelBtn);

  modal.appendChild(h2);
  modal.appendChild(p);
  modal.appendChild(actions);
  overlay.appendChild(modal);
  openModal(overlay);
}

els.updateTable.addEventListener("click", (e) => {
  e.preventDefault();
  openUpdateTableModal();
});

els.deleteTable.addEventListener("click", (e) => {
  e.preventDefault();
  openDeleteTableModal();
});

els.createTable.addEventListener("click", (e) => {
  e.preventDefault();
  openCreateTableModal();
});

els.search.addEventListener("input", (e) => {
  state.searchQuery = e.target.value;
  renderTable();
});

els.refresh.addEventListener("click", fetchTableNames);
els.addRecord.addEventListener("click", (e) => {
  e.preventDefault();
  openAddModal();
});
els.updateRecord.addEventListener("click", (e) => {
  e.preventDefault();
  openUpdateModal();
});
els.deleteRecord.addEventListener("click", (e) => {
  e.preventDefault();
  openDeleteModal();
});
els.logout.addEventListener("click", async (e) => {
  e.preventDefault();
  await api("/api/disconnect", { method: "POST" });
  window.location.href = "/login.html";
});

fetchTableNames();
