import { useEffect, useRef, useState } from 'react'
import { createAssistantConversation, getAssistantConversation, getAssistantConversations, sendAssistantMessage } from '../api'
import Icon from './Icon'

export default function AskStockroom({ user }) {
  const [open, setOpen] = useState(false)
  const [conversations, setConversations] = useState([])
  const [conversationId, setConversationId] = useState('')
  const [messages, setMessages] = useState([])
  const [draft, setDraft] = useState('')
  const [loadingList, setLoadingList] = useState(false)
  const [loadingMessages, setLoadingMessages] = useState(false)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [loaded, setLoaded] = useState(false)
  const messagesEndRef = useRef(null)

  useEffect(() => {
    if (!open || loaded) return undefined
    let live = true
    setLoadingList(true)
    ;(async () => {
      try {
        const result = await getAssistantConversations()
        if (!live) return
        if (result.conversations.length) {
          setConversations(result.conversations)
          setConversationId(result.conversations[0].id)
        } else {
          const created = await createAssistantConversation()
          if (!live) return
          setConversations([created.conversation])
          setConversationId(created.conversation.id)
        }
        setLoaded(true)
      } catch (requestError) {
        if (live) setError(requestError.message)
      } finally {
        if (live) setLoadingList(false)
      }
    })()
    return () => { live = false }
  }, [open, loaded])

  useEffect(() => {
    if (!open || !conversationId || !loaded) return undefined
    let live = true
    setLoadingMessages(true)
    setError('')
    setMessages([])
    getAssistantConversation(conversationId)
      .then((result) => live && setMessages(result.conversation.messages))
      .catch((requestError) => live && setError(requestError.message))
      .finally(() => live && setLoadingMessages(false))
    return () => { live = false }
  }, [open, conversationId, loaded])

  useEffect(() => {
    if (open) messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages, sending, open])

  async function startNewConversation() {
    setError('')
    try {
      const result = await createAssistantConversation()
      setConversations((current) => [result.conversation, ...current])
      setConversationId(result.conversation.id)
      setMessages([])
    } catch (requestError) {
      setError(requestError.message)
    }
  }

  async function submitMessage(event) {
    event.preventDefault()
    const content = draft.trim()
    if (!content || sending || !conversationId) return
    const optimisticId = `pending-${Date.now()}`
    setDraft('')
    setError('')
    setSending(true)
    setMessages((current) => [...current, { id: optimisticId, role: 'USER', content, createdAt: new Date().toISOString() }])
    try {
      const result = await sendAssistantMessage(conversationId, content)
      setMessages((current) => [...current.filter((message) => message.id !== optimisticId), { id: optimisticId, role: 'USER', content, createdAt: new Date().toISOString() }, result.message])
      setConversations((current) => current.map((conversation) => conversation.id === result.conversation.id ? { ...conversation, ...result.conversation, messages: [{ content, role: 'USER' }] } : conversation))
    } catch (requestError) {
      setMessages((current) => current.filter((message) => message.id !== optimisticId))
      setDraft(content)
      setError(requestError.message)
    } finally {
      setSending(false)
    }
  }

  const suggestions = user.role === 'MANAGER'
    ? ['What needs reordering?', 'How many staff are assigned to Gurugram?']
    : ['Which locations am I assigned to?', 'Do we have packing tape?']
  const currentConversation = conversations.find((conversation) => conversation.id === conversationId)

  return <div className="ask-stockroom-widget">
    {open && <section className="ask-stockroom-panel" aria-label="Ask Stockroom assistant">
      <header className="ask-stockroom-header">
        <span className="ask-stockroom-mark"><Icon name="assistant" size={18} /></span>
        <div className="ask-stockroom-heading"><strong>Ask Stockroom</strong><small>{user.role === 'MANAGER' ? 'Manager assistant' : 'Staff assistant'}</small></div>
        <div className="ask-stockroom-controls">
          {conversations.length > 1 && <select value={conversationId} onChange={(event) => setConversationId(event.target.value)} aria-label="Choose chat">
            {conversations.map((conversation) => <option key={conversation.id} value={conversation.id}>{conversation.title}</option>)}
          </select>}
          <button type="button" className="ask-stockroom-icon-button" onClick={startNewConversation} aria-label="Start a new chat" title="New chat"><Icon name="plus" size={16} /></button>
          <button type="button" className="ask-stockroom-icon-button" onClick={() => setOpen(false)} aria-label="Close assistant"><Icon name="close" size={16} /></button>
        </div>
      </header>
      {currentConversation && <div className="ask-stockroom-thread-title" title={currentConversation.title}>{currentConversation.title}</div>}
      <div className="ask-stockroom-messages" aria-live="polite" aria-busy={loadingMessages || sending}>
        {loadingList || loadingMessages ? <div className="ask-stockroom-status">Opening your chat…</div> : messages.length === 0 ? <div className="ask-stockroom-welcome"><span className="ask-stockroom-welcome-icon"><Icon name="assistant" size={20} /></span><strong>What can I help you find?</strong><p>Ask about items, stock, locations, or assignments.</p><div className="ask-stockroom-suggestions">{suggestions.map((suggestion) => <button key={suggestion} type="button" onClick={() => setDraft(suggestion)}>{suggestion}<Icon name="arrow" size={12} /></button>)}</div></div> : messages.map((message) => <article key={message.id} className={`ask-stockroom-message ${message.role === 'USER' ? 'from-user' : 'from-assistant'}`}><span>{message.role === 'USER' ? user.name : 'Stockroom'}</span><p>{message.content}</p></article>)}
        {sending && <div className="ask-stockroom-thinking"><span /><span /><span /> <small>Checking your stockroom…</small></div>}
        <div ref={messagesEndRef} />
      </div>
      {error && <div className="ask-stockroom-error" role="alert">{error}</div>}
      <form className="ask-stockroom-compose" onSubmit={submitMessage}>
        <textarea value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) submitMessage(event) }} placeholder="Ask about your stockroom…" maxLength={2000} rows={2} aria-label="Ask a stockroom question" disabled={sending || !conversationId} />
        <button className="ask-stockroom-send" type="submit" aria-label="Send question" disabled={!draft.trim() || sending || !conversationId}><Icon name="arrow" size={17} /></button>
      </form>
      <p className="ask-stockroom-privacy">Your question, recent chat, and relevant stock data go to Gemini. Free-tier content may be used to improve Google services. <a href="https://ai.google.dev/gemini-api/terms" target="_blank" rel="noreferrer">Review Gemini data terms</a>.</p>
    </section>}
    <button type="button" className={`ask-stockroom-launcher${open ? ' open' : ''}`} onClick={() => setOpen((current) => !current)} aria-expanded={open} aria-label={open ? 'Close Ask Stockroom' : 'Ask Stockroom'}><Icon name={open ? 'close' : 'assistant'} size={19} /><span>{open ? 'Close' : 'Ask Stockroom'}</span></button>
  </div>
}
