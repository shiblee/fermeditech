import { Link } from "react-router-dom";

const Navbar = () => {
  return (
    <nav style={styles.nav}>
      <h2 style={styles.logo}>Fermeditech</h2>
      <div style={styles.links}>
        <Link to="/" style={styles.link}>Home</Link>
      </div>
    </nav>
  );
};

const styles = {
  nav: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "12px 24px",
    background: "#1e293b",
    color: "#fff",
  },
  logo: { margin: 0 },
  links: { display: "flex", gap: "16px" },
  link: { color: "#fff", textDecoration: "none" },
};

export default Navbar;
