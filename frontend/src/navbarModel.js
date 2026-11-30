export function getNavbarModel(customerLoggedIn) {
  const adminLink = { label: "Admin", to: "/admin/login", kind: "admin" };
  const mainLinks = [
    { label: "Home", to: "/", kind: "home" },
    { label: "Shop", to: "/products", kind: "shop" },
    { label: "Bag", to: "/cart", kind: "bag" },
    { label: "Checkout", to: "/checkout", kind: "checkout" },
  ];
  if (!customerLoggedIn) {
    return {
      mainLinks,
      accountLinks: [
        { label: "Sign In", to: "/login", kind: "sign-in" },
        { label: "Sign Up", to: "/register", kind: "sign-up" },
        adminLink,
      ],
    };
  }

  return {
    mainLinks,
    accountLinks: [
      { label: "My Orders", to: "/my-orders", kind: "orders" },
      { label: "Sign Out", to: "/", kind: "sign-out" },
    ],
  };
}
