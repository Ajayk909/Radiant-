sub init()
    m.box = m.top.findNode("box")
    m.shadow = m.top.findNode("shadow")
    m.panel = m.top.findNode("panel")
    m.title = m.top.findNode("title")
    m.title.font = Font("Bold", 22)
    m.title.color = Ink().acc
    m.sel = m.top.findNode("sel")
    m.rows = m.top.findNode("rows")
    m.items = []
    m.at = 0
    m.first = 0
    m.shown = 7
end sub

' setup: { title, items: [{ label, note, on }], width, up (open upwards from where the menu sits) }
sub onSetup()
    d = m.top.setup
    m.items = d.items
    m.width = 440
    if d.width <> invalid then m.width = d.width
    m.title.text = AnyStr(d.title)
    m.at = 0
    for i = 0 to m.items.count() - 1
        if IsTrue(m.items[i].on) then m.at = i
    end for
    n = m.items.count()
    if n > m.shown then n = m.shown
    m.first = 0
    if m.at >= m.shown then m.first = m.at - m.shown + 1
    h = 74 + n * 68 + 18
    top = 0
    if IsTrue(d.up) then top = -h
    m.panel.width = m.width
    m.panel.height = h
    m.panel.translation = [0, top]
    m.shadow.width = m.width + 80
    m.shadow.height = h + 80
    m.shadow.translation = [-40, top - 40]
    m.title.translation = [36, top + 26]
    m.sel.width = m.width - 24
    m.rowsTop = top + 74
    draw()
    m.sel.translation = [12, m.rowsTop + (m.at - m.first) * 68]
    slide = -18
    if IsTrue(d.up) then slide = 18
    Rise(m.box, [0, 0], slide, 0.0, 0.24)
end sub

sub draw()
    while m.rows.getChildCount() > 0
        m.rows.removeChildIndex(0)
    end while
    last = m.first + m.shown - 1
    if last > m.items.count() - 1 then last = m.items.count() - 1
    for i = m.first to last
        it = m.items[i]
        g = m.rows.createChild("Group")
        g.translation = [12, m.rowsTop + (i - m.first) * 68]
        color = Ink().ink
        faint = Ink().ink3
        tint = "0xFFFFFFFF"
        if i = m.at then
            color = Ink().dark
            faint = "0x0E0B18AA"
            tint = Ink().dark
        end if
        mark = g.createChild("Poster")
        mark.uri = "pkg:/images/i_check.png"
        mark.width = 30
        mark.height = 30
        mark.translation = [20, 17]
        mark.blendColor = tint
        mark.visible = IsTrue(it.on)
        l = g.createChild("Label")
        l.font = Font("SemiBold", 29)
        l.color = color
        l.translation = [66, 0]
        l.width = m.width - 200
        l.height = 64
        l.vertAlign = "center"
        l.text = AnyStr(it.label)
        note = g.createChild("Label")
        note.font = Font("Medium", 24)
        note.color = faint
        note.translation = [m.width - 154, 0]
        note.width = 106
        note.height = 64
        note.vertAlign = "center"
        note.horizAlign = "right"
        note.text = AnyStr(it.note)
    end for
end sub

sub move(by as integer)
    nxt = m.at + by
    if nxt < 0 or nxt > m.items.count() - 1 then return
    m.at = nxt
    if m.at < m.first then m.first = m.at
    if m.at > m.first + m.shown - 1 then m.first = m.at - m.shown + 1
    draw()
    Glide(m.sel, "translation", [12, m.rowsTop + (m.at - m.first) * 68], 0.16, 0.0, "outQuart")
end sub

function onKeyEvent(key as string, press as boolean) as boolean
    if not press then return true
    if key = "up" then
        move(-1)
    else if key = "down" then
        move(1)
    else if key = "OK" then
        m.top.picked = m.at
    else if key = "back" or key = "left" or key = "right" or key = "options" then
        m.top.closed = true
    end if
    return true
end function
