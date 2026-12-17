import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useMe } from '../api/queries';
import { SEED_USERS, useCurrentUser } from '../user/UserContext';

export function Layout() {
  const { userId, switchUser } = useCurrentUser();
  const navigate = useNavigate();
  const me = useMe();

  const onSwitch = (id: string) => {
    switchUser(id);
    // A fault page open for one user may be a 404 for the next; start from the list.
    navigate('/faults');
  };

  return (
    <>
      <header className="app-header">
        <h1>Rail Fault Desk</h1>
        <nav>
          <NavLink to="/faults" end>
            Faults
          </NavLink>
        </nav>
        <div className="user-switch">
          <label htmlFor="user-select">Acting as</label>
          <select id="user-select" value={userId} onChange={(e) => onSwitch(e.target.value)}>
            {SEED_USERS.map((u) => (
              <option key={u.id} value={u.id}>
                {u.label}
              </option>
            ))}
          </select>
          {me.data && <span className="role-tag">{me.data.role.toLowerCase()}</span>}
        </div>
      </header>
      {/* Remount on user switch so no page keeps the previous user's data on screen. */}
      <main key={userId}>
        <Outlet />
      </main>
    </>
  );
}
