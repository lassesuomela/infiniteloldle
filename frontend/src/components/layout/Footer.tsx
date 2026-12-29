// A room has fixed bars and sheets of its own at the bottom, so there the
// footer sits at the end of the page instead of over them.
export default function Footer({ isFixed = true }: { isFixed?: boolean }) {
  return (
    <div id="footer" className={isFixed ? "fixed-bottom" : "footer--inline"}>
      <div className="text-center">
        <p className="mt-3">&copy; 2023 infiniteloldle.com</p>
      </div>
    </div>
  );
}
