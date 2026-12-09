import { Link } from 'react-router'
import Icon from './Icon'

function Brand() {
  return (
    <Link className="brand" to="/" aria-label="Stockroom home">
      <span className="brand-mark"><Icon name="package" size={20} /></span>
      <span className="brand-name">STOCKROOM</span>
    </Link>
  )
}

export default Brand
