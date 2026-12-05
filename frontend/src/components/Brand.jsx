import { Link } from 'react-router'

function Brand() {
  return (
    <Link className="brand" to="/" aria-label="Stockroom home">
      <span className="brand-mark">S</span>
      <span className="brand-name">STOCKROOM</span>
    </Link>
  )
}

export default Brand
