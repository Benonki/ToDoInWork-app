import { Outlet, Link, useLocation, useNavigate } from "react-router-dom";
import { FiLogOut } from "react-icons/fi";
import { logoutUser } from "../../firebase/auth";
import { getMeetingNotifications } from "../../api/Meetings";
import useMeetingData from "../../screens/Meetings/useMeetingData";
import "./layout.css";

const Layout = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { data } = useMeetingData(getMeetingNotifications, 5000);
  const count = data?.unreadCount || 0;
  const isActive = (path) => location.pathname === path ? "active" : "";
  const handleLogout = async () => { await logoutUser(); navigate("/login"); };
  return (
    <div className="layout">
      <nav className="navbar">
        <ul className="nav-menu">
          <li className="nav-item"><Link to="/" className={`nav-link ${isActive("/")}`}><span className="nav-text">Strona główna</span></Link></li>
          <li className="nav-item"><Link to="/teams" className={`nav-link ${location.pathname.startsWith("/teams") ? "active" : ""}`}><span className="nav-text">Zespoły</span></Link></li>
          <li className="nav-item"><Link to="/meetings" className={`nav-link ${isActive("/meetings")}`}><span className="nav-text">Spotkania{count > 0 ? ` (${count})` : ""}</span></Link></li>
          <li className="nav-item"><Link to="/profile" className={`nav-link ${isActive("/profile")}`}><span className="nav-text">Profil</span></Link></li>
        </ul>
        <button className="logout-button" onClick={handleLogout}><span className="logout-text">Wyloguj</span><FiLogOut className="logout-icon" /></button>
      </nav>
      <main className="main-content"><div className="content-wrapper"><Outlet /></div></main>
    </div>
  );
};
export default Layout;
