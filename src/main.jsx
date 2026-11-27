

import React, { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import AppointmentForm from "./AppointmentForm";
import "./style.css";

// ========================================
// DENTAL SERVICES
// ========================================

const services = [
  [
    "spark",
    "Preventive care",
    "Routine examinations and professional cleaning."
  ],
  [
    "smile",
    "Cosmetic dentistry",
    "Explore options for a brighter smile."
  ],
  [
    "align",
    "Orthodontics",
    "Consultations for braces and alignment."
  ],
  [
    "shield",
    "Restorative care",
    "Discuss options for restoring damaged teeth."
  ],
  [
    "heart",
    "Children’s dentistry",
    "Support for growing smiles."
  ],
  [
    "calendar",
    "Dental consultation",
    "Discuss your needs with a dental professional."
  ]
];

// ========================================
// SVG ICONS
// ========================================

const paths = {
  spark: "M12 2l2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5z",

  smile: "M4 4h16v16H4z M8 13q4 5 8 0 M8 9h.1 M16 9h.1",

  align: "M3 8h18M3 16h18M6 5v14M12 5v14M18 5v14",

  shield: "M12 2l8 4v6c0 5-8 10-8 10S4 17 4 12V6z M8 12l3 3 5-6",

  heart: "M12 21S2 15 2 8a5 5 0 0110-1 5 5 0 0110 1c0 7-10 13-10 13z",

  calendar: "M4 6h16v15H4z M4 10h16M8 3v6M16 3v6M8 14h2M14 14h2",

  pin: "M12 22S4 14 4 9a8 8 0 0116 0c0 5-8 13-8 13z M12 6a3 3 0 100 6 3 3 0 000-6",

  phone: "M5 3l4 4-2 3q3 5 7 7l3-2 4 4-2 2C10 22 2 14 3 5z",

  arrow: "M4 12h15m-6-6 6 6-6 6",

  tooth: "M12 4C5-1 1 5 4 12c2 4 2 10 5 10 2 0 1-8 3-8s1 8 3 8c3 0 3-6 5-10 3-7-1-13-8-8z"
};

function Icon({ name = "tooth" }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name] || paths.tooth} />
    </svg>
  );
}

// ========================================
// WEBSITE NAVIGATION
// ========================================

const nav = [
  ["/", "Home"],
  ["/about", "About us"],
  ["/services", "Services"],
  ["/doctors", "Our dentists"],
  ["/patient-info", "Patient info"],
  ["/contact", "Contact"]
];

function Link({
  to,
  children,
  className = "",
  ...rest
}) {
  return (
    <a href={to} className={className} {...rest}>
      {children}
    </a>
  );
}

function Button({
  to = "/appointment",
  children = "Book appointment",
  secondary = false
}) {
  return (
    <Link
      to={to}
      className={"btn " + (secondary ? "outline" : "")}
    >
      {children}
      <Icon name="arrow" />
    </Link>
  );
}

// ========================================
// HEADER
// ========================================

function Header({ page }) {
  const [open, setOpen] = useState(false);

  return (
    <header>
      <div className="wrap nav">

        <Link to="/" className="brand">
          <span className="brand-icon">
            <Icon />
          </span>

          <span>
            Lumina
            <span className="brand-dot">.</span>
            <small>DENTAL STUDIO</small>
          </span>
        </Link>

        <button
          className="hamburger"
          aria-expanded={open}
          aria-controls="navigation"
          aria-label="Toggle navigation"
          onClick={() => setOpen(!open)}
        >
          ☰
        </button>

        <nav
          id="navigation"
          className={open ? "open" : ""}
        >
          {nav.map(([to, label]) => (
            <Link
              key={to}
              to={to}
              aria-current={
                page === to ? "page" : undefined
              }
              onClick={() => setOpen(false)}
            >
              {label}
            </Link>
          ))}

          <Button />
        </nav>
      </div>
    </header>
  );
}

// ========================================
// SECTION HEADING
// ========================================

function Heading({ tag, title, children }) {
  return (
    <div className="heading">
      <span className="eyebrow">{tag}</span>
      <h2>{title}</h2>
      {children && <p>{children}</p>}
    </div>
  );
}

// ========================================
// HERO SECTION
// ========================================

function Hero() {
  return (
    <section className="hero wrap">

      <div className="hero-copy">

        <span className="pill">
          <span className="dot" />
          Better care. Brighter smiles.
        </span>

        <h1>
          Compassionate care for a healthier,
          <br />
          <em>happier smile.</em>
        </h1>

        <p>
          Thoughtful dental care with a personal touch.
          Your comfort and confidence are at the heart
          of every visit.
        </p>

        <div className="actions">
          <Button />

          <Button to="/services" secondary>
            Explore services
          </Button>
        </div>

        <div className="hero-note">
          <Icon name="shield" />
          A welcoming space for every smile.
        </div>

      </div>

      <div className="hero-visual">

        <img
          src="/images/hero.png"
          alt="Dental professional in a bright clinic"
        />

        <div className="float f1">
          <Icon name="shield" />
          <strong>Patient-first</strong>
          <small>Thoughtful care</small>
        </div>

        <div className="float f2">
          <Icon name="heart" />
          <strong>Personalized</strong>
          <small>Care for your smile</small>
        </div>

        <div className="float f3">
          <Icon name="calendar" />
          <strong>Plan a visit</strong>
          <small>Appointment inquiries</small>
        </div>

      </div>

    </section>
  );
}

// ========================================
// SERVICE STRIP
// ========================================

function ServiceStrip() {
  return (
    <div className="wrap">

      <div className="strip">

        {services.map(([icon, name]) => (
          <Link to="/services" key={name}>
            <Icon name={icon} />
            {name}
          </Link>
        ))}

      </div>

      <div className="benefits">

        {[
          [
            "calendar",
            "Flexible inquiries",
            "Plan your next visit"
          ],
          [
            "pin",
            "Convenient access",
            "Clinic details on request"
          ],
          [
            "shield",
            "Clear information",
            "Explore treatment options"
          ],
          [
            "heart",
            "Personalized care",
            "Your comfort matters"
          ]
        ].map(([icon, title, description]) => (
          <div key={title}>

            <Icon name={icon} />

            <span>
              <strong>{title}</strong>
              <small>{description}</small>
            </span>

          </div>
        ))}

      </div>

    </div>
  );
}

// ========================================
// SERVICES PAGE
// ========================================

function Services() {
  return (
    <section className="section wrap">

      <Heading
        tag="OUR SERVICES"
        title="Complete care for every smile."
      >
        Explore our dental service categories.
      </Heading>

      <div className="cards">

        {services.map(([icon, name, description]) => (
          <article
            key={name}
            className="service"
          >

            <span className="service-icon">
              <Icon name={icon} />
            </span>

            <h3>{name}</h3>

            <p>{description}</p>

            <Link
              to={
                "/appointment?service=" +
                encodeURIComponent(name)
              }
              className="textlink"
            >
              Ask about this service
              <Icon name="arrow" />
            </Link>

          </article>
        ))}

      </div>

    </section>
  );
}

// ========================================
// ABOUT PAGE
// ========================================

function About() {
  return (
    <section className="section wrap split">

      <div className="photo">
        <img
          src="/images/clinic.svg"
          alt="Illustration of a modern dental treatment room"
          loading="lazy"
        />
      </div>

      <div>

        <span className="eyebrow">
          ABOUT LUMINA
        </span>

        <h2>
          A welcoming approach to dental care.
        </h2>

        <p>
          Our demo clinic design puts patient comfort,
          straightforward communication and a calm
          experience first.
        </p>

        <p>
          Explore dental services and prepare for your
          first visit with helpful information.
        </p>

        <Button to="/about" secondary>
          Discover our approach
        </Button>

      </div>

    </section>
  );
}

// ========================================
// DENTISTS PAGE
// ========================================

function Doctors() {
  return (
    <section className="section wrap">

      <Heading
        tag="OUR TEAM"
        title="Meet your dental care team."
      >
        Sample profile layouts. Real practitioner
        details must be verified before launch.
      </Heading>

      <div className="cards">

        {[
          "General dentistry",
          "Orthodontics",
          "Preventive care"
        ].map((specialty, index) => (
          <article
            className="service doctor"
            key={specialty}
          >

            <div className="portrait">
              <Icon name="heart" />
            </div>

            <h3>Dentist profile {index + 1}</h3>

            <p>{specialty} · Placeholder</p>

            <Button>Inquire</Button>

          </article>
        ))}

      </div>

    </section>
  );
}

// ========================================
// FAQ DATA — UPDATED
// ========================================

const faqs = [
  [
    "How do I schedule a visit?",
    "Open the appointment page and submit a fictional demonstration request. Requests are stored in our demo database with a pending status."
  ],
  [
    "Is my appointment automatically confirmed?",
    "No. Submitting an appointment request does not confirm a booking. Actual appointment availability must be verified by clinic staff."
  ],
  [
    "What should I bring?",
    "Ask your clinic what identification or dental records are needed."
  ],
  [
    "How much will treatment cost?",
    "Costs vary according to the assessment and treatment plan. Contact the clinic for a quote."
  ],
  [
    "Can I visit without an appointment?",
    "Confirm availability with the clinic before traveling."
  ],
  [
    "Can I use my real personal information?",
    "No. This website is a fictional portfolio demonstration. Only fictional patient information should be submitted."
  ]
];

// ========================================
// FAQ PAGE
// ========================================

function FAQ() {
  return (
    <section className="section wrap faq">

      <Heading
        tag="PATIENT INFORMATION"
        title="Frequently asked questions."
      />

      {faqs.map(([question, answer]) => (
        <details key={question}>

          <summary>{question}</summary>

          <p>{answer}</p>

        </details>
      ))}

    </section>
  );
}

// ========================================
// APPOINTMENT PAGE — CLOUDFLARE D1
// ========================================

function Appointment() {
  return (
    <section className="section wrap">

      <Heading
        tag="APPOINTMENT"
        title="Plan your next visit."
      >
        Submit a demonstration appointment request
        using fictional patient information.
      </Heading>

      <AppointmentForm />

    </section>
  );
}

// ========================================
// CONTACT PAGE
// ========================================

function Contact() {
  return (
    <section className="section wrap">

      <Heading
        tag="CONTACT"
        title="We’re here to help."
      />

      <div className="cards">

        {[
          [
            "pin",
            "Location",
            "General Trias, Cavite — fictional clinic location"
          ],
          [
            "calendar",
            "Clinic hours",
            "Sample hours: Monday–Saturday, 9 AM–6 PM"
          ],
          [
            "phone",
            "Contact details",
            "Real clinic phone and email to be supplied"
          ]
        ].map(([icon, title, description]) => (
          <article
            className="service"
            key={title}
          >

            <Icon name={icon} />

            <h3>{title}</h3>

            <p>{description}</p>

          </article>
        ))}

      </div>

    </section>
  );
}

// ========================================
// CALL TO ACTION
// ========================================

function CTA() {
  return (
    <section className="wrap cta">

      <div>

        <h2>Ready for a healthier smile?</h2>

        <p>
          Explore our appointment inquiry experience.
        </p>

      </div>

      <Button />

    </section>
  );
}

// ========================================
// FOOTER — UPDATED
// ========================================

function Footer() {
  return (
    <footer>

      <div className="wrap footer">

        <div>

          <Link to="/" className="brand">
            Lumina.
          </Link>

          <p>
            Fictional dental clinic portfolio demo.
          </p>

        </div>

        <div>

          {nav.map(([to, label]) => (
            <Link key={to} to={to}>
              {label}
            </Link>
          ))}

        </div>

        <div>

          <Link to="/appointment">
            Appointment demo
          </Link>

          <a href="/staff/">Staff workspace</a>

          <p>
            Fictional appointment requests are stored
            for demonstration purposes only.
            Do not submit real patient information.
          </p>

        </div>

      </div>

      <div className="wrap copyright">
        © {new Date().getFullYear()} Lumina Dental
        Studio · Demonstration website, not a real clinic.
      </div>

    </footer>
  );
}

// ========================================
// MAIN APPLICATION AND ROUTING
// ========================================

function App() {

  const page =
    location.pathname.replace(/\/+$/, "") || "/";

  const content = {

    "/": (
      <>
        <Hero />
        <ServiceStrip />
        <Services />
        <About />
        <FAQ />
        <CTA />
      </>
    ),

    "/about": (
      <>
        <About />
        <CTA />
      </>
    ),

    "/services": (
      <>
        <Services />
        <CTA />
      </>
    ),

    "/doctors": (
      <>
        <Doctors />
        <CTA />
      </>
    ),

    "/patient-info": (
      <>
        <FAQ />
        <CTA />
      </>
    ),

    "/contact": (
      <>
        <Contact />
        <CTA />
      </>
    ),

    "/appointment": <Appointment />

  };

  useEffect(() => {

    const pageTitle =
      nav.find(([path]) => path === page)?.[1] ||
      (page === "/appointment"
        ? "Appointment"
        : "Page not found");

    document.title =
      pageTitle + " | Lumina Dental Studio";

  }, [page]);

  return (
    <>

      <a className="skip" href="#main">
        Skip to content
      </a>

      <Header page={page} />

      <main id="main">

        {content[page] || (
          <section className="section wrap">

            <h1>Page not found</h1>

            <Button to="/">
              Return home
            </Button>

          </section>
        )}

      </main>

      <Footer />

    </>
  );
}

// ========================================
// INITIALIZE REACT
// ========================================

createRoot(
  document.getElementById("root")
).render(<App />);
