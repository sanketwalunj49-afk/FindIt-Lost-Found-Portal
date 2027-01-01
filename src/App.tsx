/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { AdminDashboardView } from './components/AdminDashboardView';
import { AppShell } from './components/AppShell';
import { ForcePasswordChangeModal } from './components/ForcePasswordChangeModal';
import { HomeFeedView } from './components/HomeFeedView';
import { ItemDetailView } from './components/ItemDetailView';
import { LandingView } from './components/LandingView';
import { LoginView } from './components/LoginView';
import { MapView } from './components/MapView';
import { MessagesView } from './components/MessagesView';
import { MyItemsView } from './components/MyItemsView';
import { NotificationsView } from './components/NotificationsView';
import { ProfileSettingsView } from './components/ProfileSettingsView';
import { ReportItemView } from './components/ReportItemView';
import { UserPanelView } from './components/UserPanelView';
import { FindItProvider, useFindIt } from './context/FindItContext';

const FindItRouter: React.FC = () => {
  const { currentUser, screen, authLoading } = useFindIt();

  if (authLoading) {
    return (
      <div className="min-h-screen bg-surface flex items-center justify-center text-sm text-on-surface-variant">
        Restoring FindIt session...
      </div>
    );
  }

  if (screen === 'landing') {
    return <LandingView />;
  }

  if (!currentUser || screen === 'login') {
    return <LoginView />;
  }

  if (currentUser.mustChangePassword) {
    return <ForcePasswordChangeModal />;
  }

  return (
    <AppShell>
      {screen === 'user-panel' && <UserPanelView />}
      {screen === 'feed' && <HomeFeedView />}
      {screen === 'map' && <MapView />}
      {screen === 'report' && <ReportItemView />}
      {screen === 'detail' && <ItemDetailView />}
      {screen === 'messages' && <MessagesView />}
      {screen === 'my-items' && <MyItemsView />}
      {screen === 'notifications' && <NotificationsView />}
      {screen === 'profile' && <ProfileSettingsView />}
      {screen === 'admin' && <AdminDashboardView />}
    </AppShell>
  );
};

export default function App() {
  return (
    <FindItProvider>
      <FindItRouter />
    </FindItProvider>
  );
}
