import { useEffect, useState } from 'react'
import { Link, useOutletContext } from 'react-router'
import { createLocation, getLocations, getStaff, setStaffLocations } from '../api'
import Icon from '../components/Icon'

export default function LocationsTeamPage() {
  const { user } = useOutletContext()
  const [locations, setLocations] = useState([])
  const [staff, setStaff] = useState([])
  const [assignmentDataAvailable, setAssignmentDataAvailable] = useState(true)
  const [name, setName] = useState('')
  const [draftAssignments, setDraftAssignments] = useState({})
  const [editingId, setEditingId] = useState(null)
  const [loading, setLoading] = useState(true)
  const [savingLocation, setSavingLocation] = useState(false)
  const [savingStaff, setSavingStaff] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function loadData() {
    setLoading(true)
    setError('')
    try {
      const [locationResult, staffResult] = await Promise.all([getLocations(), getStaff()])
      setLocations(locationResult.locations)
      setStaff(staffResult.staff)
      const hasAssignmentData = staffResult.staff.every((person) => Array.isArray(person.assignments))
      setAssignmentDataAvailable(hasAssignmentData)
      setDraftAssignments(Object.fromEntries(staffResult.staff.map((person) => [
        person.id,
        (Array.isArray(person.assignments) ? person.assignments : [])
          .map((assignment) => assignment.location?.id)
          .filter(Boolean),
      ])))
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { loadData() }, [])

  async function handleAddLocation(event) {
    event.preventDefault()
    setSavingLocation(true)
    setError('')
    setNotice('')
    try {
      await createLocation(name)
      setName('')
      setNotice('Location added. You can now assign staff to it.')
      await loadData()
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSavingLocation(false)
    }
  }

  function toggleAssignment(staffId, locationId) {
    setDraftAssignments((current) => {
      const selected = new Set(current[staffId] || [])
      if (selected.has(locationId)) selected.delete(locationId)
      else selected.add(locationId)
      return { ...current, [staffId]: [...selected] }
    })
  }

  async function saveAssignment(person) {
    setSavingStaff(person.id)
    setError('')
    setNotice('')
    try {
      await setStaffLocations(person.id, draftAssignments[person.id] || [])
      setNotice(`${person.name}’s locations are up to date.`)
      setEditingId(null)
      await loadData()
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSavingStaff('')
    }
  }

  const locationCounts = new Map(locations.map((location) => [location.id, 0]))
  staff.forEach((person) => (draftAssignments[person.id] || []).forEach((locationId) => locationCounts.set(locationId, (locationCounts.get(locationId) || 0) + 1)))

  return (
    <div className="page-stack">
      <div className="page-heading-row"><div><span className="eyebrow">THE PEOPLE AND PLACES</span><h1>Locations &amp; team</h1><p>Make sure every staff member is connected to the places they look after.</p></div></div>
      {notice && <div className="inline-alert success-message" role="status"><Icon name="check" size={17} />{notice}<button className="alert-close" type="button" aria-label="Dismiss message" onClick={() => setNotice('')}><Icon name="close" size={15} /></button></div>}
      {error && <div className="inline-alert error-message" role="alert">{error}</div>}
      {!loading && !assignmentDataAvailable && <div className="inline-alert error-message" role="alert">The backend response does not include staff location assignments yet. Deploy the latest backend version, then refresh this page.</div>}

      <div className="team-overview-grid">
        <section className="surface-card locations-card">
          <div className="section-heading"><div><span className="eyebrow">WHERE STOCK LIVES</span><h2>Locations</h2></div><span className="count-badge">{locations.length}</span></div>
          <p className="section-intro">Use the names your team already uses for each place.</p>
          <form className="inline-add-form" onSubmit={handleAddLocation}><label className="sr-only" htmlFor="location-name">New location name</label><Icon name="pin" size={17} /><input id="location-name" value={name} onChange={(event) => setName(event.target.value)} maxLength="100" placeholder="e.g. Main warehouse" required /><button type="submit" className="button button-green button-small" disabled={savingLocation}>{savingLocation ? 'Adding…' : 'Add location'}</button></form>
          {loading ? <div className="table-loading compact"><span className="loading-orb" /><span>Loading locations…</span></div> : locations.length ? <div className="location-list">{locations.map((location) => <article className="location-row" key={location.id}><span className="location-row-icon"><Icon name="pin" size={17} /></span><div><strong>{location.name}</strong><small>{locationCounts.get(location.id) || 0} staff assigned</small></div><span className="location-active-dot" title="Active location" /></article>)}</div> : <div className="quiet-empty">Add a location to give stock and staff a clear home.</div>}
        </section>

        <section className="surface-card staff-card">
          <div className="section-heading"><div><span className="eyebrow">WHO LOOKS AFTER IT</span><h2>Staff assignments</h2></div><span className="count-badge">{staff.length}</span></div>
          <p className="section-intro">Staff can record stock only at locations assigned to them. Transfers need access to both places.</p>
          {loading ? <div className="table-loading compact"><span className="loading-orb" /><span>Loading team…</span></div> : staff.length ? <div className="staff-list">{staff.map((person) => {
            const assigned = (Array.isArray(person.assignments) ? person.assignments : [])
              .map((assignment) => assignment.location)
              .filter(Boolean)
            const editing = editingId === person.id
            const dirty = JSON.stringify((draftAssignments[person.id] || []).slice().sort()) !== JSON.stringify(assigned.map((entry) => entry.id).sort())
            return <article className={`staff-assignment-card${editing ? ' expanded' : ''}`} key={person.id}>
              <div className="staff-person-row"><span className="avatar avatar-light">{person.name.split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase()}</span><div className="staff-person-copy"><strong>{person.name}</strong><small>{person.email}</small></div><button className="button button-outline button-small" type="button" disabled={!assignmentDataAvailable} onClick={() => setEditingId(editing ? null : person.id)}>{editing ? 'Close' : 'Manage places'}</button></div>
              {!editing ? <div className="assigned-chips">{assigned.length ? assigned.map((place) => <span className="location-chip" key={place.id}><Icon name="pin" size={13} />{place.name}</span>) : <span className="unassigned-note">No locations assigned yet</span>}</div> : <div className="assignment-editor"><strong>Choose the places {person.name.split(/\s+/)[0]} looks after</strong>{locations.length ? <div className="assignment-options">{locations.map((place) => <label className="assignment-option" key={place.id}><input type="checkbox" checked={(draftAssignments[person.id] || []).includes(place.id)} onChange={() => toggleAssignment(person.id, place.id)} /><span className="custom-checkbox"><Icon name="check" size={13} /></span><span>{place.name}</span></label>)}</div> : <p>Add a location before assigning staff.</p>}<div className="assignment-actions"><span>{(draftAssignments[person.id] || []).length} places selected</span><button className="button button-green button-small" type="button" disabled={!dirty || savingStaff === person.id} onClick={() => saveAssignment(person)}>{savingStaff === person.id ? 'Saving…' : 'Save assignments'}</button></div></div>}
            </article>
          })}</div> : <div className="team-empty"><span className="empty-icon"><Icon name="team" size={23} /></span><h3>No staff accounts yet</h3><p>When a staff member signs up, they’ll appear here for you to assign.</p><Link className="text-arrow" to="/signup">Create a staff account<Icon name="arrow" size={15} /></Link></div>}
        </section>
      </div>

      <div className="permission-note"><span className="permission-note-icon"><Icon name="check" size={16} /></span><p><strong>Access follows the assignment.</strong> A staff member’s list of places controls where they can record receipts, issues, and transfers. Managers can work across every location.</p></div>
    </div>
  )
}
