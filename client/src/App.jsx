import { Navigate, Route, Routes } from 'react-router-dom';
import { useSelector } from 'react-redux';
import Layout from './components/Layout.jsx';
import Auth from './pages/Auth.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Workspace from './pages/Workspace.jsx';
import StateManager from './pages/StateManager.jsx';
import DeviceManager from './pages/DeviceManager.jsx';
import VersionHistory from './pages/VersionHistory.jsx';
import ConflictManager from './pages/ConflictManager.jsx';
import ActivityLogs from './pages/ActivityLogs.jsx';
import Settings from './pages/Settings.jsx';

export default function App() {
  const token = useSelector((s) => s.auth.token);
  if (!token) {
    return (
      <Routes>
        <Route path="*" element={<Auth />} />
      </Routes>
    );
  }
  
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<Dashboard />} />
        <Route path="/workspace" element={<Workspace />} />
        <Route path="/workspace/:id" element={<Workspace />} />
        <Route path="/state" element={<StateManager />} />
        <Route path="/devices" element={<DeviceManager />} />
        <Route path="/history" element={<VersionHistory />} />
        <Route path="/conflicts" element={<ConflictManager />} />
        <Route path="/activity" element={<ActivityLogs />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}