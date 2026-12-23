import { Route, Routes } from 'react-router-dom';
import Layout from './components/Layout.jsx';
import Home from './pages/Home.jsx';
import Guide from './pages/Guide.jsx';
import { LearnPage, ArticlePage } from './pages/Learn.jsx';
import { AllToolsPage, CategoryPage, ToolPage, RecentPage, FavoritesPage, SettingsPage, SupportPage, TextPage, NotFound } from './pages/pages.jsx';

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="tools" element={<AllToolsPage />} />
        <Route path="tools/:slug" element={<ToolPage />} />
        <Route path="recent" element={<RecentPage />} />
        <Route path="favorites" element={<FavoritesPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="learn" element={<LearnPage />} />
        <Route path="learn/:slug" element={<ArticlePage />} />
        <Route path="guide" element={<Guide />} />
        <Route path="privacy" element={<TextPage kind="privacy" />} />
        <Route path="contact" element={<TextPage kind="contact" />} />
        <Route path="terms" element={<TextPage kind="terms" />} />
        <Route path="support" element={<SupportPage />} />
        <Route path=":cat" element={<CategoryPage />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
