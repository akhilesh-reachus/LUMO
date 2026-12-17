import React, { useState } from 'react';
import { LoginScreen } from './components/auth/LoginScreen';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AdminShell } from './pages/admin/AdminShell';
import { UserChatbotApp } from './pages/user/UserChatbotApp';

const RootRouter: React.FC = () => {
  const { user, loading } = useAuth();
  const [adminInChatMode, setAdminInChatMode] = useState(false);

  if (loading) {
    return (
      <div className="h-screen w-screen bg-[#111820] flex items-center justify-center font-mono-num text-xs text-[#A6B0BB]">
        INITIALIZING LUMO CONTROL PLANE…
      </div>
    );
  }

  if (!user) {
    return <LoginScreen />;
  }

  // Strict RBAC: normal MEMBER users can NEVER render or access AdminShell
  if (user.role !== 'ADMIN') {
    return <UserChatbotApp />;
  }

  if (adminInChatMode) {
    return <UserChatbotApp onBackToAdmin={() => setAdminInChatMode(false)} />;
  }

  return <AdminShell onSwitchToUserChat={() => setAdminInChatMode(true)} />;
};

export function App() {
  return (
    <AuthProvider>
      <RootRouter />
    </AuthProvider>
  );
}

export default App;
