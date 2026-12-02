import Catalogue from "@/components/Catalogue";

export default function Home() {
  return (
    <>
      <header className="top">
        <a href="/" className="brand"><img src="/logo.svg" alt="PartsHub logo" width="34" height="34" /><b>PARTS<span>HUB</span> Industrial Supply</b></a>
        <a href="/admin">Admin</a>
      </header>
      <Catalogue />
    </>
  );
}
