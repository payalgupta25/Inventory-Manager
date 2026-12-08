import { Link } from 'react-router'
import Brand from '../components/Brand'
import { ThemeToggle } from '../components/ThemeContext'

function HomePage() {
  return (
    <main className="home-page min-h-screen">
      <header className="site-header">
        <Brand />
        <nav className="site-nav" aria-label="Main navigation">
          <ThemeToggle />
          <Link className="nav-signin" to="/login">Sign in</Link>
          <Link className="button button-dark nav-signup" to="/signup">Create account</Link>
        </nav>
      </header>

      <section className="hero-section">
        <div className="hero-copy">
          <p className="eyebrow"><span className="eyebrow-dot" /> INVENTORY, MADE CLEAR</p>
          <h1>Know what you have.<br /><span>Keep things moving.</span></h1>
          <p className="hero-description">
            A simple place to bring your stock into focus and make the next step feel easier.
          </p>
          <div className="hero-actions">
            <Link className="button button-green" to="/signup">Get started <span aria-hidden="true">-&gt;</span></Link>
            <Link className="text-link" to="/login">I already have an account</Link>
          </div>
          <p className="hero-note">A calm start for a more organized stockroom.</p>
        </div>

        <div className="hero-art" aria-label="Illustration of neatly arranged stockroom boxes" role="img">
          <div className="art-orbit art-orbit-one" />
          <div className="art-orbit art-orbit-two" />
          <p className="art-kicker">A CLEARER VIEW</p>
          <div className="box-stack">
            <div className="stock-box box-back"><span /></div>
            <div className="stock-box box-side"><span /></div>
            <div className="stock-box box-front"><span /></div>
          </div>
          <div className="art-caption">
            <span className="caption-line" />
            <span>Everything has its place.</span>
          </div>
          <span className="art-index">01 / 01</span>
        </div>
      </section>

      <footer className="home-footer">
        <span>Inventory &amp; Stock Control</span>
        <span>Start simple. Build with confidence.</span>
      </footer>
    </main>
  )
}

export default HomePage
