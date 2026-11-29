import "./Home.css";

const Home = () => {
  return (
    <main className="coming-soon">
      <div className="glow" aria-hidden="true" />
      <div className="content">
        <span className="brand">FERMEDITECH</span>
        <h1>Coming Soon</h1>
        <p>We&apos;re working on something new. Stay tuned.</p>
        <div className="dots" aria-hidden="true">
          <span /><span /><span />
        </div>
      </div>
      <footer>&copy; {new Date().getFullYear()} Fermeditech</footer>
    </main>
  );
};

export default Home;
