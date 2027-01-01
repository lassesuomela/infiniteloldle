import PageMeta from "../components/layout/PageMeta";
import LegalComponent from "../components/pages/Legal";

export default function Legal() {
  return (
    <div className="container pb-5">
      <PageMeta
        title="Infinite LoLdle - Legal disclaimer - Privacy policy"
        description="Infiniteloldle.com - Legal disclaimer and privacy policy section."
        path="/legal"
      />

      <h1 className="h3 text-center pb-3 pt-4">Legal</h1>

      <div className="d-flex justify-content-center pb-5">
        <div className="card p-5 w-100 w-md-75 text-start">
          <LegalComponent />
        </div>
      </div>
    </div>
  );
}
