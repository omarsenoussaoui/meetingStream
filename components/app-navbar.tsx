"use client"

import { useState, useEffect } from "react"
import Link from "next/link"
import { useRouter, usePathname } from "next/navigation"
import { Video, User, LogOut, Settings, Menu, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { apiClient } from "@/lib/api-client"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet"

interface UserData {
  id: string
  name: string
  email: string
}

export default function AppNavbar() {
  const router = useRouter()
  const pathname = usePathname()
  const [user, setUser] = useState<UserData | null>(null)
  const [loading, setLoading] = useState(true)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  const checkAuth = () => {
    // Check if user is authenticated
    const token = apiClient.getToken()
    if (token) {
      // Fetch user data
      apiClient.getMe().then((result) => {
        if (result.success && result.data?.user) {
          setUser(result.data.user)
        } else {
          // Token might be invalid, clear it
          apiClient.setToken(null)
          setUser(null)
        }
        setLoading(false)
      }).catch(() => {
        // Error fetching user, clear token
        apiClient.setToken(null)
        setUser(null)
        setLoading(false)
      })
    } else {
      setUser(null)
      setLoading(false)
    }
  }

  useEffect(() => {
    checkAuth()

    // Check authentication periodically and on storage changes
    const interval = setInterval(() => {
      checkAuth()
    }, 5000) // Check every 5 seconds

    // Listen for storage changes (when token is set/removed in another tab)
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === 'auth_token') {
        checkAuth()
      }
    }
    window.addEventListener('storage', handleStorageChange)

    // Listen for custom auth events
    const handleAuthChange = () => {
      checkAuth()
    }
    window.addEventListener('auth-changed', handleAuthChange)

    return () => {
      clearInterval(interval)
      window.removeEventListener('storage', handleStorageChange)
      window.removeEventListener('auth-changed', handleAuthChange)
    }
  }, [])

  const handleLogout = () => {
    apiClient.setToken(null)
    setUser(null)
    // Dispatch custom event to notify other components
    window.dispatchEvent(new Event('auth-changed'))
    router.push("/")
  }

  const getInitials = (name: string) => {
    if (!name || !name.trim()) {
      return "U"
    }
    return name
      .split(" ")
      .filter((n) => n.length > 0) // Filter out empty strings from multiple spaces
      .map((n) => n[0])
      .join("")
      .toUpperCase()
      .slice(0, 2) || "U" // Fallback if result is empty
  }

  const isActive = (path: string) => {
    return pathname === path
  }

  const navLinks = [
    { href: "/", label: "Accueil" },
    { href: "/join", label: "Rejoindre une réunion" },
  ]

  // Don't show navbar on room pages
  if (pathname?.startsWith("/room/")) {
    return null
  }

  return (
    <header className="border-b bg-card/50 backdrop-blur-sm sticky top-0 z-50">
      <div className="container mx-auto px-4 h-16 flex items-center justify-between">
        {/* Logo */}
        <Link href="/" className="flex items-center gap-2 font-bold text-xl hover:opacity-80 transition-opacity">
          <Video className="h-6 w-6 text-primary" />
          <span>MeetStream</span>
        </Link>

        {/* Desktop Navigation */}
        <nav className="hidden md:flex items-center gap-6">
          {navLinks.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className={`text-sm font-medium transition-colors ${
                isActive(link.href)
                  ? "text-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {link.label}
            </Link>
          ))}
        </nav>

        {/* User Menu / Auth Buttons */}
        <div className="hidden md:flex items-center gap-4">
          {loading ? (
            <div className="h-8 w-8 rounded-full bg-muted animate-pulse" />
          ) : user ? (
            <>
              {/* Create Meeting Button */}
              <Button onClick={() => router.push("/create")} variant="default" size="sm">
                Créer une réunion
              </Button>

              {/* User Dropdown */}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" className="flex items-center gap-2 hover:bg-accent">
                    <Avatar className="h-8 w-8">
                      <AvatarImage src="/placeholder-user.jpg" alt={user.name} />
                      <AvatarFallback>{getInitials(user.name)}</AvatarFallback>
                    </Avatar>
                    <span className="text-sm font-medium hidden lg:inline">{user.name}</span>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <div className="px-2 py-1.5">
                    <p className="text-sm font-medium">{user.name}</p>
                    <p className="text-xs text-muted-foreground">{user.email}</p>
                  </div>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => router.push("/profile")}>
                    <User className="mr-2 h-4 w-4" />
                    Mon profil
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={handleLogout} className="text-destructive">
                    <LogOut className="mr-2 h-4 w-4" />
                    Déconnexion
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          ) : (
            <div className="flex items-center gap-2">
              <Button variant="ghost" onClick={() => router.push("/")} size="sm">
                Connexion
              </Button>
              <Button onClick={() => router.push("/")} size="sm">
                S'inscrire
              </Button>
            </div>
          )}
        </div>

        {/* Mobile Menu Button */}
        <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
          <SheetTrigger asChild>
            <Button variant="ghost" size="icon" className="md:hidden">
              <Menu className="h-5 w-5" />
              <span className="sr-only">Toggle menu</span>
            </Button>
          </SheetTrigger>
          <SheetContent side="right" className="w-[300px] sm:w-[400px]">
            <SheetHeader>
              <SheetTitle>Navigation</SheetTitle>
              <SheetDescription>Menu de navigation</SheetDescription>
            </SheetHeader>
            <div className="mt-6 flex flex-col gap-4">
              {navLinks.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`text-base font-medium transition-colors ${
                    isActive(link.href)
                      ? "text-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {link.label}
                </Link>
              ))}
              {user && (
                <div className="pt-4 border-t">
                    <div className="flex items-center gap-3 mb-4">
                      <Avatar className="h-10 w-10">
                        <AvatarImage src="/placeholder-user.jpg" alt={user.name} />
                        <AvatarFallback>{getInitials(user.name)}</AvatarFallback>
                      </Avatar>
                      <div>
                        <p className="text-sm font-medium">{user.name}</p>
                        <p className="text-xs text-muted-foreground">{user.email}</p>
                      </div>
                    </div>
                    <Button
                      onClick={() => {
                        setMobileMenuOpen(false)
                        router.push("/create")
                      }}
                      className="w-full mb-2"
                    >
                      Créer une réunion
                    </Button>
                    <Button
                      onClick={() => {
                        setMobileMenuOpen(false)
                        router.push("/profile")
                      }}
                      variant="outline"
                      className="w-full mb-2"
                    >
                      <User className="mr-2 h-4 w-4" />
                      Mon profil
                    </Button>
                    <Button
                      onClick={() => {
                        handleLogout()
                        setMobileMenuOpen(false)
                      }}
                      variant="outline"
                      className="w-full"
                    >
                      <LogOut className="mr-2 h-4 w-4" />
                      Déconnexion
                    </Button>
                  </div>
              )}
              {!user && !loading && (
                <div className="pt-4 border-t flex flex-col gap-2">
                  <Button
                    onClick={() => {
                      setMobileMenuOpen(false)
                      router.push("/")
                    }}
                    variant="outline"
                    className="w-full"
                  >
                    Connexion
                  </Button>
                  <Button
                    onClick={() => {
                      setMobileMenuOpen(false)
                      router.push("/")
                    }}
                    className="w-full"
                  >
                    S'inscrire
                  </Button>
                </div>
              )}
            </div>
          </SheetContent>
        </Sheet>
      </div>
    </header>
  )
}

