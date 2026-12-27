' Radiant for Roku. Everything on screen lives in components/; this just opens the scene and keeps the app running.
sub Main(args as dynamic)
    screen = CreateObject("roSGScreen")
    port = CreateObject("roMessagePort")
    screen.setMessagePort(port)

    cfg = RadiantConfig()
    reg = CreateObject("roRegistrySection", "radiant")
    token = ""
    ' A sign-in only counts for the Radiant it came from (a new download may point somewhere else)
    if reg.Exists("token") and reg.Exists("server") and reg.Read("server") = cfg.server then token = reg.Read("token")

    g = screen.getGlobalNode()
    g.addFields({ server: cfg.server, token: token, who: "", role: "", torbox: false, downloads: false, version: cfg.version })

    screen.CreateScene("MainScene")
    screen.show()
    while true
        msg = wait(0, port)
        if type(msg) = "roSGScreenEvent" and msg.isScreenClosed() then return
    end while
end sub
