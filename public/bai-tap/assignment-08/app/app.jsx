const { useState, useEffect, useCallback, useRef } = React;
const TOKEN_KEY = "rbac_token";
const API_BASE = window.RBAC_CONFIG.apiBaseUrl.replace(/\/$/, "");
const getToken = () => sessionStorage.getItem(TOKEN_KEY);
const setToken = token => token ? sessionStorage.setItem(TOKEN_KEY, token) : sessionStorage.removeItem(TOKEN_KEY);
const can = (me, permission) => Boolean(me?.permissions?.includes(permission));
const sameId = (a, b) => String(a) === String(b);
const hasAllPermissions = (me, permissions) => permissions.every(permission => can(me, permission));
const api = axios.create({ baseURL: API_BASE, timeout: 15000 });

// Components only handle normalized errors; token attachment stays in one place.
api.interceptors.request.use(config => {
  const token = getToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});
api.interceptors.response.use(response => response, async original => {
  if (axios.isCancel(original)) throw { cancelled: true };
  const status = original.response?.status || 0;
  const body = original.response?.data?.error;
  const error = {
    status, code: body?.code || (status ? `HTTP_${status}` : "NETWORK_ERROR"),
    message: body?.message || (status ? `Yêu cầu không thành công (${status}).` : "Không kết nối được máy chủ. Kiểm tra mạng, máy chủ hoặc cấu hình CORS."),
    details: body?.details || []
  };
  if (original.code === "ECONNABORTED") error.message = "Máy chủ phản hồi quá lâu. Vui lòng thử lại.";
  const isLogin = original.config?.url?.endsWith("/auth/tokens");
  if (status === 401 && !isLogin) {
    error.message = "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.";
    setToken(null);
    window.dispatchEvent(new Event("auth:expired"));
  }
  if (status === 403 && !isLogin && original.config?.url !== "/me") {
    window.dispatchEvent(new CustomEvent("auth:forbidden", { detail: error }));
  }
  if (status === 404 && !["/users", "/roles", "/permissions", "/me"].includes(original.config?.url)) {
    window.dispatchEvent(new Event("resource:missing"));
  }
  throw error;
});

async function fetchRoleChoices() {
  const all = [];
  let page = 1;
  let totalPages = 1;
  do {
    const { data } = await api.get("/roles", { params: { page, limit: 100, sort: "name" } });
    all.push(...data.data);
    totalPages = data.meta.totalPages;
    page += 1;
  } while (page <= totalPages);
  return all;
}

function errorFields(error) {
  const fields = {};
  for (const item of error.details || []) {
    if (item.field) fields[item.field.split(".")[0]] = item.message;
  }
  if (error.code === "EMAIL_ALREADY_EXISTS") fields.email = error.message;
  if (error.code === "ROLE_CODE_EXISTS") fields.code = error.message;
  return fields;
}

function Field({ id, label, error, hint, children }) {
  return <div className="field">
    <label htmlFor={id}>{label}</label>
    {children}
    {hint && <p className="hint" id={`${id}-hint`}>{hint}</p>}
    {error && <p className="field-error" id={`${id}-error`} role="alert">{error}</p>}
  </div>;
}

function Modal({ title, children, onClose, busy = false, actions }) {
  const ref = useRef(null);
  const closeRef = useRef(onClose);
  const busyRef = useRef(busy);
  closeRef.current = onClose;
  busyRef.current = busy;
  useEffect(() => {
    const trigger = document.activeElement;
    const dialog = ref.current;
    const oldOverflow = document.body.style.overflow;
    dialog.showModal();
    document.body.style.overflow = "hidden";
    dialog.querySelector("input:not(:disabled), textarea:not(:disabled), button:not(:disabled)")?.focus();
    return () => {
      dialog.close();
      document.body.style.overflow = oldOverflow;
      if (trigger?.isConnected) trigger.focus();
    };
  }, []);
  return <dialog ref={ref} aria-labelledby="modal-title" onCancel={event => {
    event.preventDefault();
    if (!busyRef.current) closeRef.current();
  }}>
    <div className="modal-header"><h2 id="modal-title">{title}</h2><button type="button" className="quiet" aria-label="Đóng hộp thoại" disabled={busy} onClick={onClose}>×</button></div>
    <div className="modal-body">{children}</div>
    <div className="modal-actions">{actions}</div>
  </dialog>;
}

function Pagination({ meta, limit, onLimit, onPage, loading }) {
  const lastPage = Math.max(1, meta.totalPages);
  return <div className="pagination">
    <label className="page-size">Hiển thị <select aria-label="Số dòng mỗi trang" value={limit} disabled={loading} onChange={event => onLimit(Number(event.target.value))}>
      {[5, 10, 20].map(size => <option key={size} value={size}>{size}</option>)}
    </select> dòng · Tổng {meta.totalItems}</label>
    <div className="page-buttons"><button disabled={loading || meta.page <= 1} onClick={() => onPage(meta.page - 1)}>← Trước</button><span>Trang {meta.page}/{lastPage}</span><button disabled={loading || meta.page >= lastPage} onClick={() => onPage(meta.page + 1)}>Sau →</button></div>
  </div>;
}

function RoleBadges({ roles = [] }) {
  return <div className="badge-list">{roles.length ? roles.map(role => <span className="badge" key={role.id}>{role.name}</span>) : <span className="muted small">Chưa có vai trò</span>}</div>;
}

function LoginPage({ onLoggedIn }) {
  const [form, setForm] = useState({ email: "", password: "" });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  async function submit(event) {
    event.preventDefault();
    if (loading) return;
    if (!form.email.trim() || !form.password) return setError("Vui lòng nhập email và mật khẩu.");
    setLoading(true);
    setError("");
    try {
      const { data } = await api.post("/auth/tokens", { grantType: "password", email: form.email.trim().toLowerCase(), password: form.password });
      setToken(data.accessToken);
      await onLoggedIn();
    } catch (err) {
      setToken(null);
      setError(err.message);
    } finally { setLoading(false); }
  }
  return <div className="login-layout">
    <section className="login-intro"><p className="eyebrow">Quản trị tài khoản</p><h1>Đúng người. Đúng quyền.</h1><p>Quản lý người dùng, vai trò và quyền truy cập trong cùng một nơi.</p><ul><li><span>01</span> Đăng nhập bằng tài khoản được cấp</li><li><span>02</span> Làm việc theo quyền của bạn</li><li><span>03</span> Mọi thay đổi được lưu vào database</li></ul></section>
    <form className="login-form" onSubmit={submit}><h2>Đăng nhập</h2><p className="muted small">Chào bạn, hãy nhập thông tin tài khoản.</p>
      <Field id="login-email" label="Email"><input id="login-email" name="email" type="email" autoComplete="username" required value={form.email} onChange={event => setForm({ ...form, email: event.target.value })} /></Field>
      <Field id="login-password" label="Mật khẩu"><input id="login-password" name="password" type="password" autoComplete="current-password" required value={form.password} onChange={event => setForm({ ...form, password: event.target.value })} /></Field>
      {error && <div className="message error" role="alert">{error}</div>}
      <button type="submit" className="primary" disabled={loading}>{loading ? "Đang đăng nhập…" : "Đăng nhập →"}</button>
    </form>
  </div>;
}

function UsersPage({ me, notify, reloadMe }) {
  const [users, setUsers] = useState([]);
  const [meta, setMeta] = useState({ page: 1, limit: 5, totalItems: 0, totalPages: 1 });
  const [filters, setFilters] = useState({ q: "", status: "", roleId: "", sort: "-createdAt", page: 1, limit: 5 });
  const [search, setSearch] = useState("");
  const [roles, setRoles] = useState([]);
  const [editing, setEditing] = useState(undefined);
  const [assigning, setAssigning] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const requestId = useRef(0);
  const roleAccess = can(me, "roles:read");
  const fetchUsers = useCallback(async () => {
    const sequence = ++requestId.current;
    setLoading(true);
    try {
      const params = { ...filters };
      if (params.q.length < 2) delete params.q;
      if (!params.status) delete params.status;
      if (!params.roleId || !roleAccess) delete params.roleId;
      const { data } = await api.get("/users", { params });
      if (sequence !== requestId.current) return;
      const lastPage = Math.max(1, data.meta.totalPages);
      if (filters.page > lastPage) {
        setFilters(previous => ({ ...previous, page: lastPage }));
        return;
      }
      setUsers(data.data);
      setMeta(data.meta);
      setError("");
    } catch (err) {
      if (sequence === requestId.current) setError(err.message);
    } finally { if (sequence === requestId.current) setLoading(false); }
  }, [filters, roleAccess]);
  useEffect(() => { fetchUsers(); return () => { requestId.current += 1; }; }, [fetchUsers]);
  useEffect(() => {
    const timer = setTimeout(() => {
      const q = search.trim();
      setFilters(previous => previous.q === q ? previous : { ...previous, q, page: 1 });
    }, 400);
    return () => clearTimeout(timer);
  }, [search]);
  useEffect(() => {
    let active = true;
    async function loadRoles() {
      if (!roleAccess) return setRoles([]);
      try { const list = await fetchRoleChoices(); if (active) setRoles(list); }
      catch (err) { if (active) notify("error", err.message); }
    }
    loadRoles();
    return () => { active = false; };
  }, [roleAccess, notify]);
  useEffect(() => {
    // Reload a missing record once; a missing collection endpoint must not loop.
    const refresh = () => setFilters(previous => ({ ...previous }));
    window.addEventListener("resource:missing", refresh);
    return () => window.removeEventListener("resource:missing", refresh);
  }, []);
  const change = (key, value) => setFilters(previous => ({ ...previous, [key]: value, page: 1 }));
  async function mutate(user, action) {
    if (busy) return;
    if (action === "delete" && !window.confirm(`Xóa người dùng “${user.fullName}”? Tài khoản này sẽ không thể đăng nhập.`)) return;
    setBusy(true);
    try {
      if (action === "delete") await api.delete(`/users/${user.id}`);
      else await api.patch(`/users/${user.id}`, { status: user.status === "locked" ? "active" : "locked" });
      notify("success", action === "delete" ? "Đã xóa người dùng." : user.status === "locked" ? "Đã mở khóa tài khoản." : "Đã khóa tài khoản.");
      await fetchUsers();
    } catch (err) { notify("error", err.message); }
    finally { setBusy(false); }
  }
  async function saved() {
    setEditing(undefined);
    await fetchUsers();
    await reloadMe();
  }
  async function assigned(close = true) {
    if (close) setAssigning(null);
    await fetchUsers();
    await reloadMe();
  }
  return <section aria-labelledby="users-title">
    <div className="section-heading"><div><h2 id="users-title">Người dùng</h2><p className="muted">Tìm kiếm, cập nhật và quản lý tài khoản.</p></div>{can(me, "users:create") && <button className="primary" onClick={() => setEditing(null)}>+ Thêm người dùng</button>}</div>
    <div className="panel">
      <div className="toolbar">
        <div className="filter search"><label htmlFor="user-search">Tìm người dùng</label><input id="user-search" type="search" placeholder="Họ tên hoặc email…" value={search} onChange={event => setSearch(event.target.value)} />{search.trim().length === 1 && <p className="hint">Nhập ít nhất 2 ký tự để tìm kiếm.</p>}</div>
        <div className="filter"><label htmlFor="user-status">Trạng thái</label><select id="user-status" value={filters.status} onChange={event => change("status", event.target.value)}><option value="">Tất cả trạng thái</option><option value="active">Hoạt động</option><option value="locked">Đã khóa</option></select></div>
        {roleAccess && <div className="filter"><label htmlFor="user-role">Vai trò</label><select id="user-role" value={filters.roleId} onChange={event => change("roleId", event.target.value)}><option value="">Tất cả vai trò</option>{roles.map(role => <option key={role.id} value={role.id}>{role.name}</option>)}</select></div>}
        <div className="filter sort"><label htmlFor="user-sort">Sắp xếp</label><select id="user-sort" value={filters.sort} onChange={event => change("sort", event.target.value)}><option value="-createdAt">Mới tạo trước</option><option value="createdAt">Cũ nhất trước</option><option value="fullName">Họ tên A → Z</option><option value="email">Email A → Z</option><option value="-lastLoginAt">Đăng nhập gần đây</option></select></div>
      </div>
      {loading && <div className="loading-bar" role="status" aria-label="Đang tải danh sách" />}
      {error && <div className="message error" role="alert">{error} <button onClick={fetchUsers}>Thử lại</button></div>}
      <div className="table-scroll" tabIndex="0" role="region" aria-label="Danh sách người dùng, có thể cuộn ngang"><table aria-busy={loading}><caption>Danh sách người dùng</caption><thead><tr><th scope="col">STT</th><th scope="col">Họ tên</th><th scope="col">Email</th><th scope="col">Vai trò</th><th scope="col">Trạng thái</th><th scope="col">Thao tác</th></tr></thead><tbody>
        {users.length === 0 ? <tr><td colSpan="6" className="empty-cell"><strong>{loading ? "Đang tải người dùng…" : "Không tìm thấy người dùng"}</strong>{!loading && "Thử đổi từ khóa hoặc bộ lọc."}</td></tr> : users.map((user, index) => {
          const self = sameId(user.id, me.id);
          return <tr key={user.id}><td>{(meta.page - 1) * meta.limit + index + 1}</td><td className="person"><span className="person-name">{user.fullName} {self && <small>(bạn)</small>}</span>{user.phone && <span className="muted small">{user.phone}</span>}</td><td className="email-cell">{user.email}</td><td className="roles-cell"><RoleBadges roles={user.roles} /></td><td><span className={`badge ${user.status}`}>{user.status === "locked" ? "Đã khóa" : "Hoạt động"}</span></td><td><div className="row-actions">
            {can(me, "users:update") && <button disabled={busy} onClick={() => setEditing(user)}>Sửa</button>}
            {can(me, "roles:assign") && roleAccess && <button disabled={busy} onClick={() => setAssigning(user)}>Vai trò</button>}
            {can(me, "users:update") && <button title={self ? "Không thể tự khóa tài khoản" : undefined} disabled={self || busy} onClick={() => mutate(user, "lock")}>{user.status === "locked" ? "Mở khóa" : "Khóa"}</button>}
            {can(me, "users:delete") && <button className="danger" title={self ? "Không thể tự xóa tài khoản" : undefined} disabled={self || busy} onClick={() => mutate(user, "delete")}>Xóa</button>}
            {!can(me, "users:update") && !can(me, "roles:assign") && !can(me, "users:delete") && <span className="muted small">Chỉ xem</span>}
          </div></td></tr>;
        })}
      </tbody></table></div>
      <Pagination meta={meta} limit={filters.limit} loading={loading} onLimit={value => change("limit", value)} onPage={page => setFilters(previous => ({ ...previous, page }))} />
    </div>
    {editing !== undefined && <UserModal user={editing} roles={roles} me={me} notify={notify} onClose={() => setEditing(undefined)} onSaved={saved} />}
    {assigning && <RoleAssignModal user={assigning} roles={roles} me={me} notify={notify} onClose={() => setAssigning(null)} onSaved={assigned} />}
  </section>;
}

function UserModal({ user, roles, me, notify, onClose, onSaved }) {
  const isNew = !user;
  const [form, setForm] = useState({ email: user?.email || "", fullName: user?.fullName || "", phone: user?.phone || "", password: "", roleIds: [] });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  function change(field, value) {
    setForm(previous => ({ ...previous, [field]: value }));
    setErrors(previous => ({ ...previous, [field]: undefined }));
  }
  async function save(event) {
    event.preventDefault();
    if (saving) return;
    const clean = { email: form.email.trim().toLowerCase(), fullName: form.fullName.trim(), phone: form.phone.trim() || null };
    const validation = {};
    if (!/^\S+@\S+\.\S+$/.test(clean.email)) validation.email = "Nhập email đúng định dạng.";
    if (clean.fullName.length < 2 || clean.fullName.length > 100) validation.fullName = "Họ tên cần từ 2 đến 100 ký tự.";
    if (clean.phone && !/^\+[1-9]\d{7,14}$/.test(clean.phone)) validation.phone = "Dùng dạng quốc tế, ví dụ +84912345678.";
    if (isNew && !/^(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/.test(form.password.trim())) validation.password = "Mật khẩu cần ít nhất 8 ký tự, có chữ hoa, chữ số và ký tự đặc biệt.";
    setErrors(validation);
    if (Object.keys(validation).length) {
      document.getElementById(`user-${Object.keys(validation)[0]}`)?.focus();
      return;
    }
    setSaving(true);
    setMessage("");
    try {
      if (isNew) {
        const body = { ...clean, password: form.password.trim() };
        if (can(me, "roles:assign") && form.roleIds.length) body.roleIds = form.roleIds;
        await api.post("/users", body);
      } else {
        const changed = Object.fromEntries(Object.entries(clean).filter(([key, value]) => value !== (user[key] ?? null)));
        if (Object.keys(changed).length) await api.patch(`/users/${user.id}`, changed);
      }
      notify("success", isNew ? "Đã tạo người dùng." : "Đã cập nhật người dùng.");
      await onSaved();
    } catch (err) {
      const fields = errorFields(err);
      setErrors(fields);
      setMessage(Object.keys(fields).length ? "Vui lòng kiểm tra các trường bên dưới." : err.message);
      if (err.status === 404) onClose();
    } finally { setSaving(false); }
  }
  const inputProps = key => ({ id: `user-${key}`, value: form[key], onChange: event => change(key, event.target.value), "aria-invalid": Boolean(errors[key]), "aria-describedby": errors[key] ? `user-${key}-error` : undefined, disabled: saving });
  return <Modal title={isNew ? "Thêm người dùng" : "Sửa người dùng"} onClose={onClose} busy={saving} actions={<><button disabled={saving} onClick={onClose}>Hủy</button><button type="submit" form="user-form" className="primary" disabled={saving}>{saving ? "Đang lưu…" : "Lưu người dùng"}</button></>}>
    <form id="user-form" noValidate onSubmit={save}>
      <p className="muted small">Các trường có dấu * là bắt buộc.</p>
      {message && <p className="message error" role="alert">{message}</p>}
      <Field id="user-email" label="Email *" error={errors.email}><input {...inputProps("email")} type="email" autoComplete="off" maxLength="254" /></Field>
      <Field id="user-fullName" label="Họ và tên *" error={errors.fullName}><input {...inputProps("fullName")} autoComplete="off" maxLength="100" /></Field>
      <Field id="user-phone" label="Số điện thoại" error={errors.phone} hint="Dạng quốc tế, ví dụ +84912345678."><input {...inputProps("phone")} type="tel" autoComplete="off" /></Field>
      {isNew && <Field id="user-password" label="Mật khẩu *" error={errors.password} hint="Ít nhất 8 ký tự, gồm chữ hoa, chữ số và ký tự đặc biệt."><input {...inputProps("password")} type="password" autoComplete="new-password" /></Field>}
      {isNew && can(me, "roles:assign") && <fieldset className="check-group"><legend>Vai trò ban đầu</legend>{roles.map(role => {
        const exceeded = !hasAllPermissions(me, role.permissions);
        return <label className={`check ${exceeded ? "locked-check" : ""}`} key={role.id}><input type="checkbox" checked={form.roleIds.includes(role.id)} disabled={saving || exceeded} onChange={event => change("roleIds", event.target.checked ? [...form.roleIds, role.id] : form.roleIds.filter(id => id !== role.id))} /><span>{role.name}<small>{role.code} · {role.permissions.length} quyền{exceeded ? " — vượt quyền của bạn" : ""}</small></span></label>;
      })}<p className="hint">Không chọn vai trò: hệ thống gán vai trò Thành viên.</p>{errors.roleIds && <p className="field-error" role="alert">{errors.roleIds}</p>}</fieldset>}
    </form>
  </Modal>;
}

function RoleAssignModal({ user, roles, me, notify, onClose, onSaved }) {
  const [initial, setInitial] = useState(user.roles.map(role => String(role.id)));
  const [selected, setSelected] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [outcomes, setOutcomes] = useState([]);
  const isSelf = sameId(user.id, me.id);
  async function save() {
    if (saving) return;
    const operations = [
      ...selected.filter(id => !initial.includes(id)).map(id => ({ id, action: "gán", run: () => api.put(`/users/${user.id}/roles/${id}`) })),
      ...initial.filter(id => !selected.includes(id)).map(id => ({ id, action: "gỡ", run: () => api.delete(`/users/${user.id}/roles/${id}`) }))
    ];
    if (!operations.length) return onClose();
    setSaving(true);
    setOutcomes([]);
    try {
      const results = await Promise.allSettled(operations.map(operation => operation.run()));
      const failed = [];
      const actual = new Set(initial);
      results.forEach((result, index) => {
        const operation = operations[index];
        const name = roles.find(role => sameId(role.id, operation.id))?.name || operation.id;
        if (result.status === "fulfilled") {
          if (operation.action === "gán") actual.add(operation.id);
          else actual.delete(operation.id);
        } else failed.push(`Không thể ${operation.action} “${name}”: ${result.reason.message}`);
      });
      setInitial([...actual]);
      setOutcomes(failed);
      if (failed.length) notify("error", `${failed.length} thao tác vai trò chưa thành công. Chi tiết trong hộp thoại.`);
      else notify("success", `Đã cập nhật vai trò cho ${user.fullName}.`);
      await onSaved(failed.length === 0);
    } catch (err) { setOutcomes([err.message]); }
    finally { setSaving(false); }
  }
  return <Modal title={`Vai trò của ${user.fullName}`} onClose={onClose} busy={saving} actions={<><button disabled={saving} onClick={onClose}>Đóng</button><button className="primary" disabled={saving} onClick={save}>{saving ? "Đang lưu…" : "Lưu vai trò"}</button></>}>
    <p className="muted small">Chọn các vai trò cần gán. Bỏ chọn để gỡ vai trò.</p>
    {outcomes.length > 0 && <div className="message error" role="alert"><ul className="outcome-list">{outcomes.map((text, index) => <li key={index}>{text}</li>)}</ul><p className="hint">Các thao tác thành công đã được giữ lại.</p></div>}
    <fieldset className="check-group"><legend>Danh sách vai trò</legend>{roles.map(role => {
      const id = String(role.id);
      const exceeded = !hasAllPermissions(me, role.permissions);
      const selfLocked = isSelf && initial.includes(id);
      const disabled = exceeded || selfLocked;
      return <label className={`check ${disabled ? "locked-check" : ""}`} key={id}><input type="checkbox" checked={selected.includes(id)} disabled={saving || disabled} onChange={event => setSelected(previous => event.target.checked ? [...previous, id] : previous.filter(value => value !== id))} /><span><strong>{role.name}</strong><small>{role.code} · {role.permissions.length} quyền{exceeded && " — vượt quyền của bạn"}{selfLocked && " — không thể tự gỡ"}</small></span></label>;
    })}</fieldset>
  </Modal>;
}

function RolesPage({ me, notify, reloadMe }) {
  const [roles, setRoles] = useState([]);
  const [catalog, setCatalog] = useState([]);
  const [meta, setMeta] = useState({ page: 1, limit: 5, totalItems: 0, totalPages: 1 });
  const [filters, setFilters] = useState({ q: "", sort: "name", page: 1, limit: 5 });
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState(undefined);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const sequence = useRef(0);
  const readCatalog = can(me, "permissions:read");
  const load = useCallback(async () => {
    const request = ++sequence.current;
    setLoading(true);
    try {
      const params = { ...filters };
      if (params.q.length < 2) delete params.q;
      const [roleResponse, permissionResponse] = await Promise.all([
        api.get("/roles", { params }),
        readCatalog ? api.get("/permissions") : Promise.resolve({ data: { data: [] } })
      ]);
      if (request !== sequence.current) return;
      const lastPage = Math.max(1, roleResponse.data.meta.totalPages);
      if (filters.page > lastPage) {
        setFilters(previous => ({ ...previous, page: lastPage }));
        return;
      }
      setRoles(roleResponse.data.data);
      setMeta(roleResponse.data.meta);
      setCatalog(permissionResponse.data.data);
      setError("");
    } catch (err) { if (request === sequence.current) setError(err.message); }
    finally { if (request === sequence.current) setLoading(false); }
  }, [filters, readCatalog]);
  useEffect(() => { load(); return () => { sequence.current += 1; }; }, [load]);
  useEffect(() => {
    const timer = setTimeout(() => {
      const q = search.trim();
      setFilters(previous => previous.q === q ? previous : { ...previous, q, page: 1 });
    }, 400);
    return () => clearTimeout(timer);
  }, [search]);
  async function remove(role) {
    if (busy || !window.confirm(`Xóa vai trò “${role.name}”?`)) return;
    setBusy(true);
    try { await api.delete(`/roles/${role.id}`); notify("success", "Đã xóa vai trò."); await load(); }
    catch (err) { notify("error", err.message); if (err.status === 404) await load(); }
    finally { setBusy(false); }
  }
  async function saved() {
    setEditing(undefined);
    await load();
    await reloadMe();
  }
  return <section aria-labelledby="roles-title">
    <div className="section-heading"><div><h2 id="roles-title">Vai trò</h2><p className="muted">Tổ chức quyền truy cập theo nhiệm vụ.</p></div>{can(me, "roles:create") && <button className="primary" onClick={() => setEditing(null)}>+ Thêm vai trò</button>}</div>
    <div className="panel"><div className="toolbar"><div className="filter search"><label htmlFor="role-search">Tìm vai trò</label><input id="role-search" type="search" placeholder="Tên hoặc mã vai trò…" value={search} onChange={event => setSearch(event.target.value)} />{search.trim().length === 1 && <p className="hint">Nhập ít nhất 2 ký tự để tìm kiếm.</p>}</div><div className="filter sort"><label htmlFor="role-sort">Sắp xếp</label><select id="role-sort" value={filters.sort} onChange={event => setFilters(previous => ({ ...previous, sort: event.target.value, page: 1 }))}><option value="name">Tên A → Z</option><option value="code">Mã A → Z</option><option value="-createdAt">Mới tạo trước</option></select></div></div>
      {loading && <div className="loading-bar" role="status" aria-label="Đang tải vai trò" />}
      {error && <div className="message error" role="alert">{error} <button onClick={load}>Thử lại</button></div>}
      <div className="table-scroll" tabIndex="0" role="region" aria-label="Danh sách vai trò, có thể cuộn ngang"><table aria-busy={loading}><caption>Danh sách vai trò</caption><thead><tr><th scope="col">Mã</th><th scope="col">Tên và mô tả</th><th scope="col">Quyền</th><th scope="col">Người dùng</th><th scope="col">Loại</th><th scope="col">Thao tác</th></tr></thead><tbody>{roles.length === 0 ? <tr><td colSpan="6" className="empty-cell">{loading ? "Đang tải vai trò…" : "Không tìm thấy vai trò."}</td></tr> : roles.map(role => <tr key={role.id}><td><span className="role-code">{role.code}</span></td><td><span className="role-name">{role.name}</span><span className="role-description">{role.description || "Chưa có mô tả"}</span></td><td className="permission-cell"><span className="permission-count">{role.permissions.length} quyền</span><div className="badge-list">{role.permissions.map(permission => <span key={permission} className="badge code">{permission}</span>)}</div></td><td>{role.userCount}</td><td><span className={`badge ${role.isSystem ? "system" : ""}`}>{role.isSystem ? "Hệ thống" : "Tùy chỉnh"}</span></td><td><div className="row-actions">{can(me, "roles:update") && <button disabled={busy} onClick={() => setEditing(role)}>Sửa</button>}{can(me, "roles:delete") && !role.isSystem && <button className="danger" disabled={busy} onClick={() => remove(role)}>Xóa</button>}{!can(me, "roles:update") && !can(me, "roles:delete") && <span className="muted small">Chỉ xem</span>}</div></td></tr>)}</tbody></table></div>
      <Pagination meta={meta} limit={filters.limit} loading={loading} onLimit={limit => setFilters(previous => ({ ...previous, limit, page: 1 }))} onPage={page => setFilters(previous => ({ ...previous, page }))} />
    </div>
    {editing !== undefined && <RoleModal role={editing} catalog={catalog} me={me} notify={notify} onClose={() => setEditing(undefined)} onSaved={saved} onPartial={load} />}
  </section>;
}

function RoleModal({ role, catalog, me, notify, onClose, onSaved, onPartial }) {
  const isNew = !role;
  const [form, setForm] = useState({ code: "", name: role?.name || "", description: role?.description || "", permissions: [...(role?.permissions || [])] });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const baseline = useRef({ name: role?.name || "", description: role?.description || "", permissions: [...(role?.permissions || [])] });
  const groups = catalog.reduce((result, permission) => {
    (result[permission.resource] ||= []).push(permission);
    return result;
  }, {});
  function change(key, value) { setForm(previous => ({ ...previous, [key]: value })); setErrors(previous => ({ ...previous, [key]: undefined })); }
  async function save(event) {
    event.preventDefault();
    if (saving) return;
    const clean = { code: form.code.trim(), name: form.name.trim(), description: form.description.trim(), permissions: form.permissions };
    const validation = {};
    if (isNew && !/^[a-z][a-z0-9-]{2,49}$/.test(clean.code)) validation.code = "Mã dài 3–50 ký tự, bắt đầu bằng chữ thường; chỉ dùng a–z, 0–9 và dấu -.";
    if (clean.name.length < 2 || clean.name.length > 100) validation.name = "Tên vai trò cần từ 2 đến 100 ký tự.";
    setErrors(validation);
    if (Object.keys(validation).length) return;
    setSaving(true);
    setMessage("");
    let metadataSaved = false;
    try {
      if (isNew) await api.post("/roles", clean);
      else {
        const changed = Object.fromEntries(["name", "description"].filter(key => clean[key] !== baseline.current[key]).map(key => [key, clean[key]]));
        if (Object.keys(changed).length) {
          await api.patch(`/roles/${role.id}`, changed);
          Object.assign(baseline.current, changed);
          metadataSaved = true;
        }
        const permissionsChanged = form.permissions.length !== baseline.current.permissions.length || form.permissions.some(permission => !baseline.current.permissions.includes(permission));
        if (!role.isSystem && permissionsChanged) {
          await api.put(`/roles/${role.id}/permissions`, { permissions: form.permissions });
          baseline.current.permissions = [...form.permissions];
        }
      }
      notify("success", isNew ? "Đã tạo vai trò." : "Đã cập nhật vai trò.");
      await onSaved();
    } catch (err) {
      setErrors(errorFields(err));
      setMessage(`${metadataSaved ? "Tên và mô tả đã lưu. Bộ quyền chưa được thay đổi. " : ""}${err.message}`);
      if (metadataSaved || err.status === 404) await onPartial();
      if (err.status === 404) onClose();
    } finally { setSaving(false); }
  }
  const inputProps = key => ({ id: `role-${key}`, value: form[key], disabled: saving, onChange: event => change(key, event.target.value), "aria-invalid": Boolean(errors[key]), "aria-describedby": errors[key] ? `role-${key}-error` : undefined });
  return <Modal title={isNew ? "Thêm vai trò" : `Sửa vai trò ${role.code}`} onClose={onClose} busy={saving} actions={<><button disabled={saving} onClick={onClose}>Hủy</button><button type="submit" form="role-form" className="primary" disabled={saving}>{saving ? "Đang lưu…" : "Lưu vai trò"}</button></>}>
    <form id="role-form" noValidate onSubmit={save}>
      {message && <p className="message error" role="alert">{message}</p>}
      {isNew && <Field id="role-code" label="Mã vai trò *" error={errors.code}><input {...inputProps("code")} maxLength="50" autoComplete="off" /></Field>}
      <Field id="role-name" label="Tên vai trò *" error={errors.name}><input {...inputProps("name")} maxLength="100" /></Field>
      <Field id="role-description" label="Mô tả" error={errors.description}><textarea {...inputProps("description")} /></Field>
      <fieldset className="check-group"><legend>Bộ quyền</legend>
        {role?.isSystem && <p className="message info">Vai trò hệ thống: có thể sửa tên và mô tả, không thể thay đổi bộ quyền.</p>}
        {!catalog.length && <p className="hint">Bạn chưa có quyền xem danh mục quyền.</p>}
        {Object.entries(groups).map(([resource, permissions]) => <div className="permission-group" key={resource}><h3>{({ users: "Người dùng", roles: "Vai trò", permissions: "Danh mục quyền" })[resource] || resource}</h3>{permissions.map(permission => {
          const exceeded = !can(me, permission.code);
          const disabled = role?.isSystem || exceeded;
          return <label className={`check ${disabled ? "locked-check" : ""}`} key={permission.code}><input type="checkbox" checked={form.permissions.includes(permission.code)} disabled={saving || disabled} onChange={event => change("permissions", event.target.checked ? [...form.permissions, permission.code] : form.permissions.filter(value => value !== permission.code))} /><span><strong>{permission.code}</strong><small>{permission.description}{exceeded && " — vượt quyền của bạn"}</small></span></label>;
        })}</div>)}
        {errors.permissions && <p className="field-error" role="alert">{errors.permissions}</p>}
      </fieldset>
    </form>
  </Modal>;
}

function MyProfile({ me, reloadMe, notify }) {
  const [loading, setLoading] = useState(false);
  async function refresh() {
    setLoading(true);
    try { await reloadMe(); notify("success", "Đã cập nhật hồ sơ và quyền hiện tại."); }
    catch (err) { notify("error", err.message); }
    finally { setLoading(false); }
  }
  const initials = me.fullName.split(/\s+/).slice(-2).map(part => part[0]).join("");
  return <section aria-labelledby="profile-title"><div className="section-heading"><div><h2 id="profile-title">Hồ sơ của tôi</h2><p className="muted">Thông tin tài khoản và quyền truy cập hiện tại.</p></div><button disabled={loading} onClick={refresh}>{loading ? "Đang tải…" : "Làm mới hồ sơ"}</button></div>
    <div className="profile-grid"><article className="profile-card"><div className="avatar" aria-hidden="true">{initials}</div><h3>{me.fullName}</h3><RoleBadges roles={me.roles} /><dl><div><dt>Email</dt><dd>{me.email}</dd></div><div><dt>Điện thoại</dt><dd>{me.phone || "Chưa có"}</dd></div><div><dt>Trạng thái</dt><dd><span className={`badge ${me.status}`}>{me.status === "active" ? "Hoạt động" : "Đã khóa"}</span></dd></div><div><dt>Đăng nhập</dt><dd>{me.lastLoginAt ? new Date(me.lastLoginAt).toLocaleString("vi-VN") : "Chưa có"}</dd></div></dl></article>
      <article className="profile-card"><p className="eyebrow">Quyền hiệu lực</p><h3>{me.permissions.length} quyền truy cập</h3><p className="muted small">Tổng hợp từ tất cả vai trò đang được gán cho tài khoản.</p>{me.permissions.length ? <ul className="permission-list">{me.permissions.map(permission => <li key={permission}>{permission}</li>)}</ul> : <div className="message info">Tài khoản của bạn chưa có quyền quản trị. Bạn có thể xem hồ sơ tại đây.</div>}</article>
    </div>
  </section>;
}

function App() {
  const [me, setMe] = useState(null);
  const [checking, setChecking] = useState(Boolean(getToken()));
  const [tab, setTab] = useState("users");
  const [toast, setToast] = useState(null);
  const timer = useRef(null);
  const refreshing = useRef(false);
  const notify = useCallback((type, text) => {
    setToast({ type, text });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(null), 4000);
  }, []);
  const loadMe = useCallback(async () => {
    const { data } = await api.get("/me");
    setMe(data);
    return data;
  }, []);
  useEffect(() => {
    const expired = () => { setMe(null); notify("error", "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại."); };
    const forbidden = async event => {
      notify("error", event.detail.message);
      if (refreshing.current) return;
      refreshing.current = true;
      try { await loadMe(); } catch (err) { if (err.status !== 401) notify("error", err.message); }
      finally { refreshing.current = false; }
    };
    window.addEventListener("auth:expired", expired);
    window.addEventListener("auth:forbidden", forbidden);
    async function restore() {
      if (!getToken()) return;
      try { await loadMe(); }
      catch (err) { if (err.status !== 401) notify("error", err.message); }
      finally { setChecking(false); }
    }
    restore();
    return () => {
      clearTimeout(timer.current);
      window.removeEventListener("auth:expired", expired);
      window.removeEventListener("auth:forbidden", forbidden);
    };
  }, [loadMe, notify]);
  const tabs = [can(me, "users:read") && { key: "users", label: "Người dùng" }, can(me, "roles:read") && { key: "roles", label: "Vai trò" }, me && { key: "me", label: "Hồ sơ của tôi" }].filter(Boolean);
  const current = tabs.some(item => item.key === tab) ? tab : tabs[0]?.key;
  function logout() { setToken(null); setMe(null); setTab("users"); notify("success", "Đã đăng xuất."); }
  if (checking) return <p className="boot-message" role="status">Đang kiểm tra phiên đăng nhập…</p>;
  return <>
    {!me ? <LoginPage onLoggedIn={loadMe} /> : <>
      <header className="app-header"><div><p className="eyebrow">Quản trị tài khoản</p><h1>Người dùng &amp; phân quyền</h1><div className="identity"><strong>{me.fullName}</strong><span className="identity-email">{me.email}</span><RoleBadges roles={me.roles} /></div></div><button onClick={logout}>Đăng xuất ↗</button></header>
      <nav className="tabs" aria-label="Chức năng quản trị">{tabs.map(item => <button key={item.key} aria-current={current === item.key ? "page" : undefined} onClick={() => setTab(item.key)}>{item.label}</button>)}</nav>
      {current === "users" && <UsersPage me={me} notify={notify} reloadMe={loadMe} />}
      {current === "roles" && <RolesPage me={me} notify={notify} reloadMe={loadMe} />}
      {current === "me" && <MyProfile me={me} notify={notify} reloadMe={loadMe} />}
    </>}
    {toast && <div className={`toast ${toast.type}`} role={toast.type === "error" ? "alert" : "status"}><span>{toast.text}</span><button aria-label="Đóng thông báo" onClick={() => setToast(null)}>×</button></div>}
  </>;
}

ReactDOM.createRoot(document.getElementById("root")).render(<App />);
