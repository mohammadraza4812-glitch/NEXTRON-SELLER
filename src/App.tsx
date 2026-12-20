import React from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { Footer, TopNav } from './components/Shell';
import { HomePage } from './pages/HomePage';
import { BrowsePage } from './pages/BrowsePage';
import { AccountDetailPage } from './pages/AccountDetailPage';
import {
  AdminLoginPage,
  BuyerLoginPage,
  BuyerSignupPage,
  ForgotPasswordPage,
} from './pages/AuthPages';
import {
  BuyerDashboardPage,
  BuyerNotificationsPage,
  BuyerOrdersPage,
} from './pages/BuyerPages';
import { ChatWorkspace } from './pages/ChatWorkspace';
import { AdminDashboard } from './pages/admin/AdminDashboard';
import { PrivacyPage, TermsPage } from './pages/LegalPages';

const RouterView: React.FC = () => {
  const { path } = useApp();
  const clean = path.split('?')[0].replace(/\/+$/, '') || '/';

  if (clean === '/') return <HomePage />;
  if (clean === '/browse') return <BrowsePage />;
  if (clean.startsWith('/accounts/')) {
    const id = Number(clean.split('/')[2]);
    if (Number.isInteger(id) && id > 0) return <AccountDetailPage listingId={id} />;
    return <BrowsePage />;
  }
  if (clean === '/login') return <BuyerLoginPage />;
  if (clean === '/signup') return <BuyerSignupPage />;
  if (clean === '/forgot-password') return <ForgotPasswordPage />;
  if (clean === '/dashboard') return <BuyerDashboardPage />;
  if (clean === '/orders') return <BuyerOrdersPage />;
  if (clean === '/notifications') return <BuyerNotificationsPage />;
  if (clean === '/chat') return <ChatWorkspace />;
  if (clean.startsWith('/chat/')) {
    const cid = Number(clean.split('/')[2]);
    return <ChatWorkspace initialConversationId={Number.isInteger(cid) ? cid : null} />;
  }
  if (clean === '/admin/login') return <AdminLoginPage />;
  if (clean === '/admin') return <AdminDashboard />;
  if (clean === '/terms') return <TermsPage />;
  if (clean === '/privacy') return <PrivacyPage />;

  return <HomePage />;
};

export default function App() {
  return (
    <AppProvider>
      <div className="flex min-h-screen flex-col bg-[#07070c] text-slate-100">
        <TopNav />
        <main className="flex-1">
          <RouterView />
        </main>
        <Footer />
      </div>
    </AppProvider>
  );
}
