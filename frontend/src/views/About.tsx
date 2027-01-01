import PageMeta from "../components/layout/PageMeta";
import AboutComponent from "../components/pages/About";

export default function About() {
  return (
    <div className="container mb-5 pb-4">
      <PageMeta
        title="Infinite LoLdle - Ultimate LoL quiz - About"
        description="Explore an endless world of knowledge and test your expertise as you guess and identify the champions."
        path="/about"
      />

      <h1 className="h3 text-center pb-3 pt-4">About</h1>

      <div className="d-flex justify-content-center">
        <div className="card p-5 w-100 w-md-75 text-start">
          <AboutComponent />
        </div>
      </div>
    </div>
  );
}
