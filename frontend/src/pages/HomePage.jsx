import { Link } from 'react-router'
import Brand from '../components/Brand'
import Icon from '../components/Icon'
import { ThemeToggle } from '../components/ThemeContext'

const workflow = [
  { number: '01', title: 'Know what belongs', detail: 'Keep a shared catalog of items, categories, units, and reorder points.', icon: 'items' },
  { number: '02', title: 'Record what happened', detail: 'Receive, use, transfer, or adjust stock with a clear movement record.', icon: 'movement' },
  { number: '03', title: 'See where to act', detail: 'Check balances and low-stock signals for each location separately.', icon: 'pin' },
]

function HomePage() {
  return (
    <main className="home-page min-h-screen">
      <header className="site-header">
        <Brand />
        <nav className="site-nav" aria-label="Main navigation">
          <ThemeToggle />
          <Link className="nav-signin" to="/login">Sign in</Link>
          <Link className="button button-dark nav-signup" to="/signup">Create staff account</Link>
        </nav>
      </header>

      <section className="hero-section">
        <div className="hero-copy">
          <p className="eyebrow"><span className="eyebrow-dot" /> A STOCKROOM THAT STAYS IN SYNC</p>
          <h1>Every item has a place.<br /><span>Every move has a reason.</span></h1>
          <p className="hero-description">
            Stockroom helps managers and staff keep location balances clear, record stock changes, and spot what needs attention before it becomes a scramble.
          </p>
          <div className="hero-actions">
            <Link className="button button-green" to="/signup">Set up a staff account <span aria-hidden="true">→</span></Link>
            <Link className="text-link" to="/login">Sign in to your stockroom</Link>
          </div>
          <p className="hero-note">Built around the real work: receiving, using, moving, and counting stock.</p>
        </div>

        <div className="hero-art" aria-label="Illustration of stock tracked separately at two locations" role="img">
          <div className="art-orbit art-orbit-one" />
          <div className="art-orbit art-orbit-two" />
          <div className="stock-visual-heading"><span>ONE CATALOG</span><span className="visual-heading-line" /><span>MANY PLACES</span></div>
          <div className="stock-visual">
            <div className="visual-shelf visual-shelf-top"><span className="mini-box mini-box-lime" /><span className="mini-box mini-box-sage" /><span className="mini-box mini-box-paper" /></div>
            <div className="visual-shelf visual-shelf-bottom"><span className="mini-box mini-box-paper mini-box-wide" /><span className="mini-box mini-box-sage mini-box-wide" /></div>
            <div className="visual-location-row"><span className="visual-pin"><Icon name="pin" size={15} /></span><span><strong>Location A</strong><small>Its own balance</small></span><span className="visual-status">Tracked</span></div>
            <div className="visual-location-row"><span className="visual-pin"><Icon name="pin" size={15} /></span><span><strong>Location B</strong><small>Its own balance</small></span><span className="visual-status">Tracked</span></div>
          </div>
          <div className="art-caption"><span className="caption-line" /><span>One clear record, from shelf to shelf.</span></div>
          <span className="art-index">STOCKROOM / 01</span>
        </div>
      </section>

      <section className="home-workflow" aria-labelledby="workflow-title">
        <div className="home-section-heading">
          <div><p className="eyebrow">A SIMPLE WORKING RHYTHM</p><h2 id="workflow-title">From stock change to next step.</h2></div>
          <p>Instead of disconnected counts, each movement updates the balance and stays in the item’s history.</p>
        </div>
        <div className="workflow-grid">
          {workflow.map((step) => <article className="workflow-card" key={step.number}>
            <div className="workflow-card-top"><span className="workflow-icon"><Icon name={step.icon} size={18} /></span><span className="workflow-number">{step.number}</span></div>
            <h3>{step.title}</h3><p>{step.detail}</p>
          </article>)}
        </div>
      </section>

      <section className="home-roles" aria-label="What each role does">
        <div className="role-intro"><p className="eyebrow">ONE STOCKROOM, CLEAR RESPONSIBILITIES</p><h2>Made for the people who keep things moving.</h2></div>
        <article className="role-card"><span className="role-card-label"><Icon name="team" size={16} /> MANAGER</span><p>Set up the catalog and locations, assign staff, review stock movement, and follow location-specific reorder alerts.</p></article>
        <article className="role-card"><span className="role-card-label"><Icon name="movement" size={16} /> STAFF</span><p>See assigned locations, check item balances and history, and record the stock changes that happen during the day.</p></article>
      </section>

      <footer className="home-footer">
        <span><Brand /></span>
        <span>Inventory control, with a clear record of every move.</span>
      </footer>
    </main>
  )
}

export default HomePage
