// ─── الأحاديث النبوية ────────────────────────────────────────────────────────
//   /hadith                 home: «حديث اليوم», continue, books, favourites, source
//   /hadith/search?q=       search in what is on this device
//   /hadith/:book           chapters (?s=<id> opens one chapter)
//   /hadith/:book/:number   one hadith
// Data and offline: src/hadith/data.js. Source: fawazahmed0/hadith-api (Unlicense).
import { useEffect } from 'react';
import { Routes, Route, useLocation } from 'react-router-dom';
import HadithHome from '../hadith/HadithHome';
import HadithBook from '../hadith/HadithBook';
import HadithView from '../hadith/HadithView';
import HadithSearch from '../hadith/HadithSearch';
import NotFoundHadith from '../hadith/NotFoundHadith';

export default function HadithPage() {
  const { pathname, search } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname, search]);
  return (
    <Routes>
      <Route index element={<HadithHome />} />
      <Route path="search" element={<HadithSearch />} />
      <Route path=":book" element={<HadithBook />} />
      <Route path=":book/:number" element={<HadithView />} />
      <Route path="*" element={<NotFoundHadith />} />
    </Routes>
  );
}
