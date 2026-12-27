sub init()
    k = Ink()
    m.bgOff = m.top.findNode("bgOff")
    m.bgOn = m.top.findNode("bgOn")
    m.name = m.top.findNode("name")
    m.name.font = Font("SemiBold", 30)
    m.name.color = k.ink
    m.detail = m.top.findNode("detail")
    m.detail.font = Font("Regular", 24)
    m.detail.color = k.ink3
    m.badge = m.top.findNode("badge")
    m.badge.font = Font("Bold", 22)
    m.badge.color = k.bolt
    m.bar = m.top.findNode("bar")
    m.barBg = m.top.findNode("barBg")
end sub

sub onSize()
    w = m.top.width
    h = m.top.height
    m.bgOff.width = w
    m.bgOff.height = h
    m.bgOn.width = w
    m.bgOn.height = h
    m.name.width = w - 300
    m.detail.width = w - 72
    m.badge.width = 240
    m.badge.translation = [w - 276, 22]
    m.barBg.translation = [36, h - 16]
    m.barBg.width = w - 72
    m.bar.translation = [36, h - 16]
    onContent()
end sub

sub onContent()
    c = m.top.itemContent
    if c = invalid then return
    m.name.text = c.title
    m.detail.text = c.description
    b = ""
    if c.hasField("badge") then b = c.badge
    m.badge.text = b
    p = 0.0
    if c.hasField("progress") then p = c.progress
    if p > 0.01 and m.top.width > 0 then
        if p > 1 then p = 1
        m.bar.width = (m.top.width - 72) * p
        m.bar.visible = true
        m.barBg.visible = true
    else
        m.bar.visible = false
        m.barBg.visible = false
    end if
end sub

sub onFocus()
    f = m.top.focusPercent
    if not m.top.listHasFocus then f = 0
    m.bgOn.opacity = f
    m.bgOff.opacity = 1 - f
    ' Dark type on the white row
    k = Ink()
    if f > 0.5 then
        m.name.color = k.dark
        m.detail.color = "0x0E0B18B0"
        m.badge.color = "0x6A4DF0FF"
    else
        m.name.color = k.ink
        m.detail.color = k.ink3
        m.badge.color = k.bolt
    end if
end sub
