sub init()
    m.card = m.top.findNode("card")
    m.shadow = m.top.findNode("shadow")
    m.art = m.top.findNode("art")
    m.ph = m.top.findNode("ph")
    m.phText = m.top.findNode("phText")
    m.phText.font = Font("SemiBold", 24)
    m.phText.color = Ink().ink2
    m.ring = m.top.findNode("ring")
    m.name = m.top.findNode("name")
    m.name.font = Font("SemiBold", 24)
    m.name.color = Ink().ink
    m.bar = m.top.findNode("bar")
    m.barBg = m.top.findNode("barBg")
    m.art.observeField("loadStatus", "onLoaded")
end sub

sub onSize()
    w = m.top.width
    h = m.top.height
    if w = 0 or h = 0 then return
    m.shadow.width = w + 80
    m.shadow.height = h + 80
    m.shadow.translation = [-40, -40]
    m.ph.width = w
    m.ph.height = h
    m.phText.width = w - 24
    m.phText.height = h
    m.phText.translation = [12, 0]
    m.art.width = w
    m.art.height = h
    m.ring.width = w + 24
    m.ring.height = h + 24
    ' Drawn for the exact sizes used, so the corners stay crisp
    size = Int(w).toStr() + "x" + Int(h).toStr()
    if size = "200x300" or size = "170x255" or size = "190x285" then m.ring.uri = "pkg:/images/ring_" + size + ".png" else m.ring.uri = "pkg:/images/ring.9.png"
    m.ring.translation = [-12, -12]
    m.barBg.width = w
    m.barBg.translation = [0, h - 8]
    m.bar.translation = [0, h - 8]
    m.card.scaleRotateCenter = [w / 2, h / 2]
    m.name.width = w + 80
    m.name.translation = [-40, h + 22]
    onContent()
end sub

sub onContent()
    c = m.top.itemContent
    if c = invalid then return
    m.phText.text = c.title
    m.art.uri = c.HDPosterUrl
    m.name.text = c.title
    p = 0.0
    if c.hasField("progress") then p = c.progress
    if p > 0.01 and m.top.width > 0 then
        if p > 1 then p = 1
        m.bar.width = m.top.width * p
        m.bar.visible = true
        m.barBg.visible = true
    else
        m.bar.visible = false
        m.barBg.visible = false
    end if
end sub

sub onLoaded()
    m.phText.visible = (m.art.loadStatus <> "ready")
end sub

sub onFocus()
    f = m.top.focusPercent
    if not (m.top.rowListHasFocus or m.top.gridHasFocus) then f = 0
    s = 1 + 0.1 * f
    m.shadow.opacity = f
    m.card.scale = [s, s]
    m.ring.opacity = f
    m.name.opacity = f
end sub
