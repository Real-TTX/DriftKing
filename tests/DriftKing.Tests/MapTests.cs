using DriftKing.Business;
using DriftKing.Game;

namespace DriftKing.Tests;

public sealed class MapTests
{
    [Fact]
    public void Offline_map_and_competition_ids_remain_stable()
    {
        var keys = SeedContent.Maps().Select(m => m.Key).ToList();
        Assert.Equal(["pass", "deck", "harbor", "city", "airfield", "bay", "shrine"], keys);
        var events = SeedContent.Competitions(key => keys.IndexOf(key) + 1);
        Assert.Equal([2L, 3L, 4L, 1L, 1L, 5L, 6L, 7L], events.Select(e => e.MapId));
    }

    [Fact]
    public void Open_world_is_not_available_for_ranked_rooms()
    {
        Assert.False(MapCatalog.Exists("tokyo"));
    }

    [Theory]
    [InlineData("airfield", 3, 1102)]
    [InlineData("bay", 2, 1998)]
    [InlineData("shrine", 3, 1014)]
    public void New_tracks_are_ready_for_solo_and_online_races_from_level_one(string key, int laps, int length)
    {
        var map = Assert.Single(SeedContent.Maps(), m => m.Key == key);
        Assert.True(map.IsEnabled);
        Assert.Equal(1, map.UnlockLevel);
        Assert.Equal(map.Name, MapCatalog.Find(key)?.Name);
        var options = new RoomOptions(key, "race", null, null, 3, null, null, null);
        foreach (var solo in new[] { true, false })
        {
            var settings = RoomSetup.For(map, options, 8, solo);
            Assert.Equal(key, settings.Map.Key);
            Assert.Equal(laps, settings.Laps);
            Assert.Equal((double)length, settings.LengthM);
            Assert.Equal(3, settings.Bots);
        }
    }
}
