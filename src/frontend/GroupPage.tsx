import { useEffect, useState, type FormEvent } from "react";
import { ArrowRight, Copy, Plus, UsersRound } from "lucide-react";

type Dish = {
  id: string;
  name: string;
  price: number;
  restaurant_name: string;
  spice_level: number;
  quantity?: number;
  subtotal?: number;
};
type Member = {
  id: string;
  user_id: string | null;
  name: string;
  diet: string;
  allergens: string[];
  cuisine: string;
  max_spice: number;
  items: Dish[];
  subtotal: number;
};
type Group = {
  id: string;
  code: string;
  city: string;
  budget: number;
  remaining: number;
  total: number;
  owner_id: string;
  placed_order_id: string | null;
  allergens: string[];
  members: Member[];
};
type Preview = Group & {
  confirmation_id: string;
  expires_at: string;
  requires_additional_confirmation: boolean;
};
const money = (value: number) => `₹${value.toLocaleString("en-IN")}`;

export function GroupPage({
  token,
  userId,
}: {
  token: string;
  userId: string;
}) {
  const [group, setGroup] = useState<Group | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [highConfirmed, setHighConfirmed] = useState(false);
  const [name, setName] = useState("");
  const [code, setCode] = useState(
    new URLSearchParams(window.location.search).get("group") ?? "",
  );
  const [budget, setBudget] = useState(1200);
  const [guestName, setGuestName] = useState("");
  const [guestDiet, setGuestDiet] = useState("veg");
  const [guestAllergens, setGuestAllergens] = useState("");
  const [guestCuisine, setGuestCuisine] = useState("");
  const [guestSpice, setGuestSpice] = useState(5);
  const [memberId, setMemberId] = useState("");
  const [query, setQuery] = useState("");
  const [dishes, setDishes] = useState<Dish[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const request = async <T,>(
    path: string,
    method = "GET",
    body?: unknown,
  ): Promise<T> => {
    const response = await fetch(path, {
      method,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error ?? "Group request failed");
    return payload as T;
  };
  const action = async (work: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Group request failed");
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    let active = true;
    void request<Group | null>("/api/groups/latest")
      .then((value) => {
        if (active) {
          setGroup(value);
          if (value) setBudget(value.budget);
        }
      })
      .catch((e) => {
        if (active) setError(String(e));
      });
    return () => {
      active = false;
    };
  }, [token]);
  useEffect(() => {
    if (!group || group.placed_order_id) {
      setDishes([]);
      return;
    }
    const member =
      group.members.find(
        (m) =>
          m.id === memberId &&
          (group.owner_id === userId || m.user_id === userId),
      ) ??
      group.members.find(
        (m) => group.owner_id === userId || m.user_id === userId,
      );
    if (!member) return;
    if (member.id !== memberId) setMemberId(member.id);
    const params = new URLSearchParams({ member_id: member.id, query });
    let active = true;
    void request<Dish[]>(`/api/groups/${group.id}/suggestions?${params}`)
      .then((value) => {
        if (active) setDishes(value);
      })
      .catch((e) => {
        if (active) setError(String(e));
      });
    return () => {
      active = false;
    };
  }, [
    token,
    group?.id,
    group?.members.length,
    group?.budget,
    memberId,
    query,
    group?.placed_order_id,
  ]);
  const owner = group?.owner_id === userId;
  const selected = group?.members.find((m) => m.id === memberId);
  const create = (event: FormEvent) => {
    event.preventDefault();
    void action(async () => {
      const value = await request<Group>("/api/groups", "POST", {
        budget,
        name,
      });
      setGroup(value);
      setPreview(null);
    });
  };
  const join = (event: FormEvent) => {
    event.preventDefault();
    void action(async () => {
      const value = await request<Group>("/api/groups/join", "POST", {
        code,
        name,
      });
      setGroup(value);
      setPreview(null);
    });
  };
  const addGuest = (event: FormEvent) => {
    event.preventDefault();
    if (!group) return;
    void action(async () => {
      const value = await request<Group>(
        `/api/groups/${group.id}/members`,
        "POST",
        {
          name: guestName,
          diet: guestDiet,
          allergens: guestAllergens
            .split(",")
            .map((x) => x.trim())
            .filter(Boolean),
          cuisine: guestCuisine,
          max_spice: guestSpice,
        },
      );
      setGroup(value);
      setPreview(null);
      setGuestName("");
      setGuestAllergens("");
    });
  };
  const updateBudget = (event: FormEvent) => {
    event.preventDefault();
    if (!group) return;
    void action(async () => {
      setGroup(
        await request<Group>(`/api/groups/${group.id}/budget`, "PUT", {
          budget,
        }),
      );
      setPreview(null);
    });
  };
  const setItem = (dish: Dish, quantity: number) => {
    if (!group || !selected) return;
    void action(async () => {
      setGroup(
        await request<Group>(`/api/groups/${group.id}/items`, "PUT", {
          member_id: selected.id,
          dish_id: dish.id,
          quantity,
        }),
      );
      setPreview(null);
    });
  };
  const getPreview = () => {
    if (!group) return;
    void action(async () => {
      setPreview(
        await request<Preview>(`/api/groups/${group.id}/preview`, "POST", {}),
      );
      setHighConfirmed(false);
    });
  };
  const place = () => {
    if (!group || !preview) return;
    void action(async () => {
      await request(`/api/groups/${group.id}/place`, "POST", {
        confirmation_id: preview.confirmation_id,
        confirm_high_total: highConfirmed,
      });
      setGroup(await request<Group>(`/api/groups/${group.id}`));
      setPreview(null);
    });
  };
  const share = async () => {
    if (!group) return;
    try {
      await navigator.clipboard.writeText(
        `${window.location.origin}/?group=${encodeURIComponent(group.code)}#group`,
      );
      setCopied(true);
    } catch {
      setError("Copy unavailable. Share the code shown below.");
    }
  };
  return (
    <div className="group-page">
      <div className="page-heading">
        <span className="eyebrow">EAT BETTER TOGETHER</span>
        <h1>Group ordering</h1>
        <p>
          Choose for each person, keep a shared budget, and let the organizer
          confirm.
        </p>
      </div>
      {error && (
        <p className="group-error" role="alert">
          {error}
        </p>
      )}
      {!group ? (
        <div className="group-start">
          <form className="surface group-card" onSubmit={create}>
            <UsersRound size={27} />
            <h2>Start a group</h2>
            <p>Invite a friend with a code, or add guests yourself.</p>
            <label>
              Your name
              <input
                required
                maxLength={60}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label>
              Shared budget (₹)
              <input
                required
                type="number"
                min="1"
                max="100000"
                value={budget}
                onChange={(e) => setBudget(Number(e.target.value))}
              />
            </label>
            <button className="primary-button" disabled={busy}>
              Create group <ArrowRight size={17} />
            </button>
          </form>
          <form className="surface group-card" onSubmit={join}>
            <h2>Join a group</h2>
            <p>
              Use the organizer’s code. Your diet and allergies come from your
              profile.
            </p>
            <label>
              Group code
              <input
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            </label>
            <label>
              Your name
              <input
                required
                maxLength={60}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <button className="outline-button" disabled={busy}>
              Join group
            </button>
          </form>
        </div>
      ) : (
        <>
          <div className="surface group-overview">
            <div>
              <span className="eyebrow">SHARED ORDER · {group.city}</span>
              <h2>
                {group.members.length}{" "}
                {group.members.length === 1 ? "person" : "people"} at the table
              </h2>
              <p>
                Allergy safety applies to the entire group:{" "}
                {group.allergens.join(", ") || "no listed allergens"}.
              </p>
            </div>
            <div className="group-share">
              <strong>{group.code}</strong>
              <button className="outline-button" onClick={() => void share()}>
                <Copy size={15} /> {copied ? "Copied" : "Copy invite link"}
              </button>
              <button
                className="text-button"
                onClick={() => {
                  setGroup(null);
                  setPreview(null);
                  setMemberId("");
                }}
              >
                Start or join another group
              </button>
            </div>
          </div>
          {group.placed_order_id ? (
            <div className="surface group-card">
              <h2>Group order placed</h2>
              <p>
                This simulated order was confirmed by the organizer. Track it on
                the Orders page.
              </p>
              <strong>Order ID: {group.placed_order_id}</strong>
            </div>
          ) : (
            <>
              {owner && (
                <div className="group-start">
                  <form className="surface group-card" onSubmit={addGuest}>
                    <h2>Add a guest</h2>
                    <p>
                      Enter each person’s restrictions before choosing food.
                    </p>
                    <label>
                      Name
                      <input
                        required
                        maxLength={60}
                        value={guestName}
                        onChange={(e) => setGuestName(e.target.value)}
                      />
                    </label>
                    <div className="group-fields">
                      <label>
                        Diet
                        <select
                          value={guestDiet}
                          onChange={(e) => setGuestDiet(e.target.value)}
                        >
                          <option value="veg">Vegetarian</option>
                          <option value="jain">Jain</option>
                          <option value="eggetarian">Eggetarian</option>
                          <option value="nonveg">Non-vegetarian</option>
                        </select>
                      </label>
                      <label>
                        Max spice
                        <select
                          value={guestSpice}
                          onChange={(e) =>
                            setGuestSpice(Number(e.target.value))
                          }
                        >
                          {[0, 1, 2, 3, 4, 5].map((x) => (
                            <option key={x} value={x}>
                              {x}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <label>
                      Allergies, comma separated
                      <input
                        value={guestAllergens}
                        onChange={(e) => setGuestAllergens(e.target.value)}
                        placeholder="peanut, dairy"
                      />
                    </label>
                    <label>
                      Preferred cuisine (optional)
                      <input
                        value={guestCuisine}
                        onChange={(e) => setGuestCuisine(e.target.value)}
                        placeholder="Indian"
                      />
                    </label>
                    <button className="outline-button" disabled={busy}>
                      <Plus size={16} /> Add guest
                    </button>
                  </form>
                  <form className="surface group-card" onSubmit={updateBudget}>
                    <h2>Shared budget</h2>
                    <p>Every added dish is checked against this total.</p>
                    <label>
                      Budget (₹)
                      <input
                        required
                        type="number"
                        min="1"
                        max="100000"
                        value={budget}
                        onChange={(e) => setBudget(Number(e.target.value))}
                      />
                    </label>
                    <button className="outline-button" disabled={busy}>
                      Update budget
                    </button>
                  </form>
                </div>
              )}
              <div className="group-start">
                <section className="surface group-card">
                  <h2>Choose a plate</h2>
                  <p>
                    Select a member to see eligible dishes. Group allergies
                    apply to everyone.
                  </p>
                  <label>
                    Ordering for
                    <select
                      value={memberId}
                      onChange={(e) => {
                        setMemberId(e.target.value);
                        setQuery("");
                      }}
                    >
                      {group.members
                        .filter((m) => owner || m.user_id === userId)
                        .map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label>
                    Find food
                    <input
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="Search eligible dishes"
                    />
                  </label>
                  <div className="group-dishes">
                    {dishes.length ? (
                      dishes.map((dish) => (
                        <div key={dish.id}>
                          <span>
                            <strong>{dish.name}</strong>
                            <small>
                              {dish.restaurant_name} · spice {dish.spice_level}{" "}
                              · {money(dish.price)}
                            </small>
                          </span>
                          <button
                            className="add-button"
                            disabled={busy}
                            onClick={() =>
                              setItem(
                                dish,
                                (selected?.items.find(
                                  (item) => item.id === dish.id,
                                )?.quantity ?? 0) + 1,
                              )
                            }
                          >
                            <Plus size={15} /> Add
                          </button>
                        </div>
                      ))
                    ) : (
                      <p>No eligible dishes match this search.</p>
                    )}
                  </div>
                </section>
                <section className="surface group-card">
                  <h2>Combined cart</h2>
                  <p>
                    Shared budget: {money(group.budget)} · Remaining:{" "}
                    {money(group.remaining)}
                  </p>
                  {group.members.map((member) => (
                    <div className="group-member" key={member.id}>
                      <h3>
                        {member.name}{" "}
                        <small>
                          {member.diet} · {money(member.subtotal)}
                        </small>
                      </h3>
                      <p>
                        Allergies: {member.allergens.join(", ") || "none"}
                        {member.cuisine ? ` · ${member.cuisine}` : ""}
                      </p>
                      {member.items.length ? (
                        member.items.map((item) => (
                          <div className="group-line" key={item.id}>
                            <span>
                              {item.name} × {item.quantity}
                            </span>
                            <strong>{money(item.subtotal ?? 0)}</strong>
                            {(owner || member.user_id === userId) && (
                              <button
                                aria-label={`Remove one ${item.name} for ${member.name}`}
                                onClick={() => {
                                  setMemberId(member.id);
                                  setItemForMember(
                                    member.id,
                                    item,
                                    item.quantity! - 1,
                                  );
                                }}
                              >
                                −
                              </button>
                            )}
                          </div>
                        ))
                      ) : (
                        <small>No dishes yet</small>
                      )}
                    </div>
                  ))}
                  <div className="summary-total">
                    <span>Group total</span>
                    <b>{money(group.total)}</b>
                  </div>
                  {owner && (
                    <button
                      className="primary-button"
                      disabled={busy || group.total === 0}
                      onClick={getPreview}
                    >
                      Review group order <ArrowRight size={16} />
                    </button>
                  )}
                  {preview && (
                    <div className="group-confirm">
                      <h3>Confirm simulated group order?</h3>
                      <p>
                        {group.members.length} people · {money(preview.total)} ·
                        expires{" "}
                        {new Date(preview.expires_at).toLocaleTimeString()}
                      </p>
                      {preview.requires_additional_confirmation && (
                        <label>
                          <input
                            type="checkbox"
                            checked={highConfirmed}
                            onChange={(e) => setHighConfirmed(e.target.checked)}
                          />{" "}
                          I separately confirm this total above ₹2,000
                        </label>
                      )}
                      <button
                        className="primary-button"
                        disabled={
                          busy ||
                          (preview.requires_additional_confirmation &&
                            !highConfirmed)
                        }
                        onClick={place}
                      >
                        Yes, place group order
                      </button>
                      <button
                        className="text-button"
                        onClick={() => setPreview(null)}
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </section>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );

  function setItemForMember(id: string, dish: Dish, quantity: number) {
    if (!group) return;
    void action(async () => {
      setGroup(
        await request<Group>(`/api/groups/${group.id}/items`, "PUT", {
          member_id: id,
          dish_id: dish.id,
          quantity,
        }),
      );
      setPreview(null);
    });
  }
}
