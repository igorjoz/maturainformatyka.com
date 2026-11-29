import Arrow from "./Arrow";

export default function Footer({
  year,
  name,
  personal,
}: {
  year: number;
  name: string;
  personal: string;
}) {
  return (
    <footer className="container footer">
      <span>
        © {year} {name}
      </span>
      <span>Matura z informatyki. Przygotowanie z planem. <a href="/#o-mnie">O mnie</a></span>
      <a href={personal}>
        Strona osobista <Arrow diagonal />
      </a>
      <div className="footer-privacy">
        <a href="/polityka-prywatnosci/">Polityka prywatności</a>
        <button type="button" data-analytics-settings="" aria-controls="analytics-consent" aria-expanded="false" hidden>
          Ustawienia prywatności
        </button>
      </div>
      <span className="page-end" data-page-end aria-hidden="true" />
    </footer>
  );
}
