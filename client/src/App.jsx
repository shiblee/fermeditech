import { BrowserRouter, Routes, Route } from "react-router-dom";
import Home from "./pages/Home";

// Navbar abhi hidden hai (Coming Soon page). Launch ke time wapas add karo:
// import Navbar from "./components/Navbar";

const App = () => {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="*" element={<Home />} />
      </Routes>
    </BrowserRouter>
  );
};

export default App;
